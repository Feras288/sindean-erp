"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileJson,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import {
  MATERIAL_CATEGORY_LABELS,
  ORDER_STATUS_META,
  QUALITY_REASON_CATALOG,
  STATIONS_5_META,
} from "@/domain/reports/config";
import {
  formatRiyadhDateTime,
  formatSarAmount,
  minorToSar,
  roundNum,
  validateAnalyticsImportJson,
} from "@/domain/reports/engine";
import {
  REPORTS_SCHEMA_VERSION,
  type AnalyticsMaterialMovementDto,
  type AnalyticsOrderDto,
  type AnalyticsQualityInspectionDto,
  type AnalyticsStationOperationDto,
  type ReportsWorkspaceResponse,
} from "@/domain/reports/types";

export type DrillDownPayload =
  | {
      kind: "ORDERS";
      titleAr: string;
      subtitleAr: string;
      orders: AnalyticsOrderDto[];
      canViewCommercialValues: boolean;
    }
  | {
      kind: "OPERATIONS";
      titleAr: string;
      subtitleAr: string;
      operations: AnalyticsStationOperationDto[];
    }
  | {
      kind: "INSPECTIONS";
      titleAr: string;
      subtitleAr: string;
      inspections: AnalyticsQualityInspectionDto[];
    }
  | {
      kind: "MOVEMENTS";
      titleAr: string;
      subtitleAr: string;
      movements: AnalyticsMaterialMovementDto[];
    };

export function DrillDownDrawer({
  payload,
  onClose,
}: {
  payload: DrillDownPayload | null;
  onClose: () => void;
}) {
  if (!payload) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start bg-black/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={payload.titleAr}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col bg-[#FAF8F5] shadow-2xl dark:bg-stone-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#E3D9CB] bg-white px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div>
            <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
              {payload.titleAr}
            </h2>
            <p className="mt-0.5 text-xs text-[#5C534B] dark:text-stone-400">
              {payload.subtitleAr}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق درج التفاصيل"
            className="rounded-xl border border-[#E3D9CB] p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {payload.kind === "ORDERS" && (
            <div className="space-y-2.5">
              {payload.orders.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E3D9CB] p-6 text-center text-sm text-[#5C534B]">
                  لا توجد طلبات مطابقة لهذا التحديد.
                </p>
              ) : (
                payload.orders.map((o) => {
                  const st = ORDER_STATUS_META[o.status];
                  return (
                    <div
                      key={o.orderId}
                      className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            dir="ltr"
                            className="font-mono text-sm font-extrabold text-[#171412] dark:text-stone-100"
                          >
                            {o.orderId}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${st?.badgeClass ?? ""}`}
                          >
                            {st?.labelAr ?? o.status}
                          </span>
                        </div>
                        <Link
                          href={`/orders/${encodeURIComponent(o.orderId)}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B553E]"
                        >
                          <span>فتح الطلب</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-[#5C534B] dark:text-stone-400 sm:grid-cols-3">
                        <div>
                          العميل:{" "}
                          <strong className="text-[#171412] dark:text-stone-200">
                            {o.customerName}
                          </strong>
                        </div>
                        <div>
                          الأبواب:{" "}
                          <strong dir="ltr" className="font-mono text-[#171412] dark:text-stone-200">
                            {o.doorCount}
                          </strong>
                        </div>
                        {payload.canViewCommercialValues &&
                          o.approvedTotalMinor !== null && (
                            <div>
                              القيمة المعتمدة:{" "}
                              <strong dir="ltr" className="font-mono text-[#0E6B4E] dark:text-emerald-400">
                                {formatSarAmount(minorToSar(o.approvedTotalMinor), 2)}
                              </strong>
                            </div>
                          )}
                        <div>الإنشاء: {formatRiyadhDateTime(o.createdAt)}</div>
                        <div>الاعتماد: {formatRiyadhDateTime(o.approvedAt)}</div>
                        <div>الجاهزية: {formatRiyadhDateTime(o.readyAt)}</div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {payload.kind === "OPERATIONS" && (
            <div className="overflow-x-auto rounded-2xl border border-[#E3D9CB] bg-white dark:border-stone-800 dark:bg-stone-900">
              <table className="w-full min-w-[520px] text-right text-xs">
                <thead>
                  <tr className="border-b border-[#E3D9CB] bg-[#F2EDE6]/70 text-[#5C534B] dark:border-stone-800 dark:bg-stone-800 dark:text-stone-300">
                    <th className="px-3 py-2.5">الباب</th>
                    <th className="px-3 py-2.5">الطلب</th>
                    <th className="px-3 py-2.5">المحطة</th>
                    <th className="px-3 py-2.5">الفعلي النشط</th>
                    <th className="px-3 py-2.5">المرجعي</th>
                    <th className="px-3 py-2.5">التوقف</th>
                    <th className="px-3 py-2.5">النوع</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
                  {payload.operations.map((op) => {
                    const actMin = roundNum(op.activeDurationMs / 60_000, 1);
                    const expMin = roundNum(op.expectedDurationMs / 60_000, 1);
                    const pauMin = roundNum(op.pausedDurationMs / 60_000, 1);
                    const over = op.activeDurationMs > op.expectedDurationMs;
                    return (
                      <tr key={op.operationId}>
                        <td className="px-3 py-2 font-mono font-bold">
                          <span dir="ltr">{op.doorId}</span>
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            href={`/orders/${encodeURIComponent(op.orderId)}`}
                            className="font-mono text-[#0E6B4E] underline dark:text-emerald-400"
                          >
                            {op.orderId}
                          </Link>
                        </td>
                        <td className="px-3 py-2 font-semibold">
                          {STATIONS_5_META[op.stationId]?.nameAr ?? op.stationId}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono font-bold ${
                            over ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"
                          }`}
                        >
                          <span dir="ltr">{actMin} د</span>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          <span dir="ltr">{expMin} د</span>
                        </td>
                        <td className="px-3 py-2 font-mono text-amber-700 dark:text-amber-400">
                          <span dir="ltr">{pauMin} د</span>
                        </td>
                        <td className="px-3 py-2">
                          {op.isRework ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              إعادة عمل
                            </span>
                          ) : (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                              مرور أول
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {payload.kind === "INSPECTIONS" && (
            <div className="space-y-2.5">
              {payload.inspections.map((ins) => (
                <div
                  key={ins.inspectionId}
                  className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 text-xs dark:border-stone-800 dark:bg-stone-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span dir="ltr" className="font-mono font-bold">
                        {ins.doorId}
                      </span>
                      <span className="text-[#5C534B]">· المحاولة #{ins.attemptNumber}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          ins.result === "PASSED"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-rose-100 text-rose-900"
                        }`}
                      >
                        {ins.result === "PASSED" ? "مطابق" : "مرفوض"}
                      </span>
                    </div>
                    <Link
                      href={`/orders/${encodeURIComponent(ins.orderId)}`}
                      className="font-mono text-[#0E6B4E] underline dark:text-emerald-400"
                    >
                      {ins.orderId}
                    </Link>
                  </div>
                  {ins.rejectionReasonIds.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {ins.rejectionReasonIds.map((rid) => (
                        <span
                          key={rid}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-900"
                        >
                          {QUALITY_REASON_CATALOG[rid]?.labelAr ?? rid}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[#5C534B] dark:text-stone-400">
                    {ins.responsibleStationId && (
                      <span>
                        المحطة المسؤولة:{" "}
                        <strong className="text-[#171412] dark:text-stone-200">
                          {STATIONS_5_META[ins.responsibleStationId]?.nameAr}
                        </strong>
                      </span>
                    )}
                    {ins.reworkStartStationId && (
                      <span>
                        محطة بدء إعادة العمل:{" "}
                        <strong className="text-[#B87A3D]">
                          {STATIONS_5_META[ins.reworkStartStationId]?.nameAr}
                        </strong>
                      </span>
                    )}
                    <span>التاريخ: {formatRiyadhDateTime(ins.inspectedAt)}</span>
                  </div>
                  {ins.notesAr && (
                    <p className="mt-1.5 text-[#5C534B] dark:text-stone-300">
                      {ins.notesAr}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {payload.kind === "MOVEMENTS" && (
            <div className="overflow-x-auto rounded-2xl border border-[#E3D9CB] bg-white dark:border-stone-800 dark:bg-stone-900">
              <table className="w-full min-w-[520px] text-right text-xs">
                <thead>
                  <tr className="border-b border-[#E3D9CB] bg-[#F2EDE6]/70 text-[#5C534B] dark:border-stone-800 dark:bg-stone-800 dark:text-stone-300">
                    <th className="px-3 py-2.5">المادة</th>
                    <th className="px-3 py-2.5">التصنيف</th>
                    <th className="px-3 py-2.5">نوع الحركة</th>
                    <th className="px-3 py-2.5">الكمية</th>
                    <th className="px-3 py-2.5">الطلب</th>
                    <th className="px-3 py-2.5">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DDD1]/70 dark:divide-stone-800">
                  {payload.movements.map((m) => (
                    <tr key={m.movementId}>
                      <td className="px-3 py-2 font-bold">{m.materialNameAr}</td>
                      <td className="px-3 py-2">
                        {MATERIAL_CATEGORY_LABELS[m.category] ?? m.category}
                      </td>
                      <td className="px-3 py-2">
                        {m.movementType === "PRODUCTION_ISSUE" ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            صرف فعلي
                          </span>
                        ) : m.movementType === "MATERIAL_RETURN" ? (
                          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                            إرجاع فعلي
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            حجز (مستبعد)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono font-bold">
                        <span dir="ltr">
                          {m.quantity} {m.unit}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono">
                        {m.orderId ? (
                          <Link
                            href={`/orders/${encodeURIComponent(m.orderId)}`}
                            className="text-[#0E6B4E] underline dark:text-emerald-400"
                          >
                            {m.orderId}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2">
                        {formatRiyadhDateTime(m.occurredAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// JSON IMPORT & VALIDATION MODAL (Section 52 — Separate from Formal Export!)
// ============================================================================

export function JsonImportModal({
  open,
  workspace,
  busy,
  onClose,
  onCommitImport,
  onResetDemo,
}: {
  open: boolean;
  workspace: ReportsWorkspaceResponse;
  busy: boolean;
  onClose: () => void;
  onCommitImport: (rawJson: string) => Promise<boolean>;
  onResetDemo: () => Promise<void>;
}) {
  const [rawJson, setRawJson] = useState("");
  const [fileErrorAr, setFileErrorAr] = useState<string | null>(null);

  const existingIds = useMemo(
    () => ({
      orderIds: new Set(workspace.orders.map((o) => o.orderId)),
      operationIds: new Set(workspace.operations.map((op) => op.operationId)),
      inspectionIds: new Set(workspace.inspections.map((i) => i.inspectionId)),
      movementIds: new Set(
        workspace.materialMovements.map((m) => m.movementId)
      ),
      consumptionIds: new Set(
        workspace.materialConsumptions.map((c) => c.consumptionId)
      ),
    }),
    [workspace]
  );

  const validation = useMemo(() => {
    if (!rawJson.trim()) return null;
    return validateAnalyticsImportJson(rawJson, existingIds);
  }, [rawJson, existingIds]);

  if (!open) return null;

  const loadSamplePayload = (mode: "VALID" | "CONFLICT") => {
    setFileErrorAr(null);
    const nowIso = workspace.generatedAt;
    const nowMs = Date.parse(nowIso);
    const createdIso = new Date(nowMs - 4 * 86_400_000).toISOString();
    const approvedIso = new Date(nowMs - 3.5 * 86_400_000).toISOString();
    const readyIso = new Date(nowMs - 1 * 86_400_000).toISOString();

    if (mode === "CONFLICT") {
      setRawJson(
        JSON.stringify(
          {
            schemaVersion: REPORTS_SCHEMA_VERSION,
            orders: [
              {
                orderId: "ORD-2026-0042",
                customerId: "CUST-RAYYAN",
                customerName: "مؤسسة الريان للمقاولات",
                status: "IN_PRODUCTION",
                specVersion: "SPEC-V2",
                createdAt: createdIso,
                approvedAt: approvedIso,
                readyAt: null,
                deliveredAt: null,
                baseApprovedTotalMinor: 2400000,
                approvedRevisionDeltaMinor: 0,
                approvedTotalMinor: 2400000,
                vatRateBps: 1500,
                confirmedPaidMinor: 1000000,
                pendingPaidMinor: 0,
                doorCount: 1,
                hasRework: false,
                hasMaterialShortageNote: false,
                revisions: [],
                doors: [],
              },
            ],
            operations: [
              {
                operationId: "OP-BAD-NEG",
                doorId: "DR-000999",
                orderId: "ORD-2026-0042",
                stationId: "CUTTING",
                startedAt: createdIso,
                completedAt: readyIso,
                activeDurationMs: -1200,
                pausedDurationMs: 0,
                queueDurationMs: 0,
                expectedDurationMs: 720000,
                isRework: false,
                status: "COMPLETED",
              },
            ],
          },
          null,
          2
        )
      );
      return;
    }

    const suffix = String(Math.floor(nowMs / 1000) % 10000).padStart(4, "0");
    const newOrdId = `ORD-IMP-${suffix}`;
    const newDoorId = `DR-IMP-${suffix}`;
    setRawJson(
      JSON.stringify(
        {
          schemaVersion: REPORTS_SCHEMA_VERSION,
          orders: [
            {
              orderId: newOrdId,
              customerId: "CUST-RAWABI",
              customerName: "شركة الروابي المستوردة (تجريبي)",
              distributorId: "DIST-NAJD",
              distributorName: "شركة نجد للحلول المعمارية — الرياض",
              salesRepresentativeId: "REP-KHALID",
              salesRepresentativeName: "خالد العتيبي",
              city: "الرياض",
              status: "READY",
              specVersion: "SPEC-V1",
              createdAt: createdIso,
              submittedAt: createdIso,
              approvedAt: approvedIso,
              readyAt: readyIso,
              deliveredAt: null,
              baseApprovedTotalMinor: 1150000,
              approvedRevisionDeltaMinor: 0,
              approvedTotalMinor: 1150000,
              vatRateBps: 1500,
              confirmedPaidMinor: 1150000,
              pendingPaidMinor: 0,
              doorCount: 4,
              hasRework: false,
              hasMaterialShortageNote: false,
              revisions: [],
              doors: [
                {
                  doorId: `${newDoorId}-1`,
                  orderId: newOrdId,
                  modelId: "FLAT",
                  finishId: "light_oak",
                  createdModelId: "FLAT",
                  createdFinishId: "light_oak",
                  manufacturedModelId: "FLAT",
                  manufacturedFinishId: "light_oak",
                  approvedSpecificationVersion: "SPEC-V1",
                  currentProductionLocation: "جاهز بعد الجودة",
                  qualityStatus: "PASSED",
                  readyAt: readyIso,
                },
                {
                  doorId: `${newDoorId}-2`,
                  orderId: newOrdId,
                  modelId: "FLAT",
                  finishId: "light_oak",
                  createdModelId: "FLAT",
                  createdFinishId: "light_oak",
                  manufacturedModelId: "FLAT",
                  manufacturedFinishId: "light_oak",
                  approvedSpecificationVersion: "SPEC-V1",
                  currentProductionLocation: "جاهز بعد الجودة",
                  qualityStatus: "PASSED",
                  readyAt: readyIso,
                },
                {
                  doorId: `${newDoorId}-3`,
                  orderId: newOrdId,
                  modelId: "LINE-H",
                  finishId: "natural_teak",
                  createdModelId: "LINE-H",
                  createdFinishId: "natural_teak",
                  manufacturedModelId: "LINE-H",
                  manufacturedFinishId: "natural_teak",
                  approvedSpecificationVersion: "SPEC-V1",
                  currentProductionLocation: "جاهز بعد الجودة",
                  qualityStatus: "PASSED",
                  readyAt: readyIso,
                },
                {
                  doorId: `${newDoorId}-4`,
                  orderId: newOrdId,
                  modelId: "LINE-H",
                  finishId: "natural_teak",
                  createdModelId: "LINE-H",
                  createdFinishId: "natural_teak",
                  manufacturedModelId: "LINE-H",
                  manufacturedFinishId: "natural_teak",
                  approvedSpecificationVersion: "SPEC-V1",
                  currentProductionLocation: "جاهز بعد الجودة",
                  qualityStatus: "PASSED",
                  readyAt: readyIso,
                },
              ],
            },
          ],
          operations: [
            {
              operationId: `OP-IMP-${suffix}`,
              doorId: `${newDoorId}-1`,
              orderId: newOrdId,
              stationId: "CUTTING",
              operatorName: "أ. سالم الدوسري",
              startedAt: approvedIso,
              completedAt: readyIso,
              activeDurationMs: 11 * 60_000,
              pausedDurationMs: 0,
              queueDurationMs: 10 * 60_000,
              expectedDurationMs: 12 * 60_000,
              isRework: false,
              status: "COMPLETED",
            },
          ],
          inspections: [
            {
              inspectionId: `QC-IMP-${suffix}`,
              doorId: `${newDoorId}-1`,
              orderId: newOrdId,
              modelId: "FLAT",
              finishId: "light_oak",
              attemptNumber: 1,
              inspectedAt: readyIso,
              result: "PASSED",
              rejectionReasonIds: [],
              responsibleStationId: null,
              reworkStartStationId: null,
              passedAfterRework: false,
              inspectorName: "م. ناصر العتيبي",
              notesAr: "سجل مستورد مطابق",
            },
          ],
          materialMovements: [],
          materialConsumptions: [],
        },
        null,
        2
      )
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setFileErrorAr("حجم الملف يتجاوز الحد المسموح (2 ميجابايت).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFileErrorAr(null);
      setRawJson(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => setFileErrorAr("تعذر قراءة الملف المختار.");
    reader.readAsText(file, "utf-8");
  };

  const handleSubmit = async () => {
    if (!validation?.valid) return;
    const ok = await onCommitImport(rawJson);
    if (ok) {
      setRawJson("");
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="استيراد بيانات تحليلية JSON"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] shadow-2xl dark:border-stone-800 dark:bg-stone-950"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-white px-5 py-4 dark:border-stone-800 dark:bg-stone-900">
          <div className="flex items-center gap-2.5">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold text-[#171412] dark:text-stone-100">
                استيراد بيانات تجريبية وإدارة المحاكاة (JSON)
              </h2>
              <p className="text-xs text-[#5C534B] dark:text-stone-400">
                أداة اختبار مستقلة عن زر «تصدير التقرير» الشكلي — تتحقق من المخطط وتمنع تكرار السجلات.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="rounded-xl p-1.5 text-[#5C534B] hover:bg-[#F2EDE6] dark:text-stone-300 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3 py-2 text-xs font-bold text-[#171412] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200">
              <Upload className="h-3.5 w-3.5 text-[#0E6B4E]" />
              <span>رفع ملف JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileChange}
              />
            </label>
            <button
              type="button"
              onClick={() => loadSamplePayload("VALID")}
              className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              تعبئة نموذج JSON صالح
            </button>
            <button
              type="button"
              onClick={() => loadSamplePayload("CONFLICT")}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              اختبار كشف التعارضات والتكرار
            </button>
          </div>

          {fileErrorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900">
              {fileErrorAr}
            </div>
          )}

          <div>
            <label
              htmlFor="reports-json-input"
              className="mb-1 block text-xs font-bold text-[#221E1B] dark:text-stone-200"
            >
              محتوى JSON (الإصدار المعتمد: {REPORTS_SCHEMA_VERSION})
            </label>
            <textarea
              id="reports-json-input"
              dir="ltr"
              rows={8}
              value={rawJson}
              onChange={(e) => setRawJson(e.target.value)}
              placeholder='{"schemaVersion":"22.1.0","orders":[...],"operations":[...]}'
              className="w-full rounded-xl border border-[#E3D9CB] bg-white p-3 font-mono text-xs text-[#171412] focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
            />
          </div>

          {validation && (
            <div
              className={`rounded-2xl border p-3.5 text-xs ${
                validation.valid
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                {validation.valid ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                )}
                <span>
                  {validation.valid
                    ? "تم اجتياز فحص السلامة بنجاح — جاهز للاستيراد وإعادة الحساب"
                    : "تقرير التعارضات — تم إيقاف الدمج الصامت لحماية دقة التحليلات"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 font-mono text-[11px]">
                <span>طلبات: {validation.counts.orders}</span>
                <span>عمليات: {validation.counts.operations}</span>
                <span>فحوص: {validation.counts.inspections}</span>
                <span>حركات: {validation.counts.movements}</span>
              </div>
              {validation.issues.length > 0 && (
                <ul className="mt-2 space-y-1.5 border-t border-rose-200 pt-2 dark:border-rose-800">
                  {validation.issues.map((iss, idx) => (
                    <li key={idx} className="leading-relaxed">
                      <strong>[{iss.code}]</strong> {iss.messageAr}{" "}
                      {iss.affectedCount > 0 && (
                        <span>
                          (المتأثر: {iss.affectedCount}
                          {iss.affectedIds.length > 0
                            ? ` — ${iss.affectedIds.slice(0, 5).join(", ")}`
                            : ""}
                          )
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3D9CB] bg-white px-5 py-3.5 dark:border-stone-800 dark:bg-stone-900">
          {workspace.permissions.canResetDemo ? (
            <button
              type="button"
              disabled={busy}
              onClick={onResetDemo}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>إعادة ضبط البيانات المرجعية</span>
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E3D9CB] px-4 py-2 text-xs font-bold text-[#5C534B] hover:bg-[#F2EDE6] dark:border-stone-700 dark:text-stone-300"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={busy || !validation?.valid}
              onClick={handleSubmit}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:cursor-not-allowed disabled:opacity-45"
            >
              استيراد وتحديث التقارير
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
