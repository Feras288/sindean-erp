"use client";

import React from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowUpLeft,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  Factory,
  FileCheck2,
  Play,
  Printer,
  QrCode,
  RotateCcw,
  ShieldAlert,
  UserCheck,
} from "lucide-react";
import { APPROVAL_ROLE_META, APPROVAL_STATUS_META } from "@/domain/approval/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import { formatQueueWaitDuration } from "@/domain/approval/engine";
import type {
  ApprovalOrderDto,
  ApprovalReadinessEvaluation,
  ApprovalRoleKey,
  BomAvailabilitySummary,
  PaymentEvaluationSummary,
  TechnicalEvaluationSummary,
} from "@/domain/approval/types";

interface Props {
  order: ApprovalOrderDto;
  role: ApprovalRoleKey;
  tech: TechnicalEvaluationSummary;
  bom: BomAvailabilitySummary;
  payment: PaymentEvaluationSummary;
  readiness: ApprovalReadinessEvaluation;
  darkMode: boolean;
  busy: boolean;
  onStartReview: () => Promise<void>;
  onOpenForwardModal: () => void;
  onOpenCorrectionModal: () => void;
  onOpenApproveModal: (withShortage: boolean) => void;
  onOpenRejectModal: () => void;
  onOpenSuccessDetails: () => void;
  onSwitchRole?: (nextRole: ApprovalRoleKey) => void;
  onExportJson: () => void;
  onAttemptDuplicateApprovalTest: () => Promise<void>;
}

export function ApprovalDecisionPanel({
  order,
  role,
  tech,
  bom,
  payment,
  readiness,
  darkMode,
  busy,
  onStartReview,
  onOpenForwardModal,
  onOpenCorrectionModal,
  onOpenApproveModal,
  onOpenRejectModal,
  onOpenSuccessDetails,
  onSwitchRole,
  onExportJson,
  onAttemptDuplicateApprovalTest,
}: Props) {
  const roleMeta = APPROVAL_ROLE_META[role];
  const stMeta = APPROVAL_STATUS_META[order.status];

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const readinessBannerCls =
    readiness.readinessState === "BLOCKED_TECHNICAL"
      ? "border-rose-400 bg-rose-50 text-rose-950"
      : readiness.readinessState === "READY_CLEAN_APPROVAL" ||
          readiness.readinessState === "READY_TO_FORWARD"
        ? "border-emerald-400 bg-emerald-50 text-emerald-950"
        : readiness.readinessState === "READY_WITH_SHORTAGE"
          ? "border-amber-400 bg-amber-50 text-amber-950"
          : darkMode
            ? "border-stone-700 bg-stone-900 text-stone-100"
            : "border-stone-300 bg-stone-100 text-stone-900";

  return (
    <aside
      data-testid="approval-decision-panel"
      aria-label="لوحة اتخاذ القرار"
      className={`space-y-4 rounded-3xl border p-4 shadow-sm ${cardCls}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
        <div>
          <h2 className="text-sm font-black">لوحة القرار التنفيذي</h2>
          <p className="text-[10.5px] text-stone-500">
            الدور النشط: <strong>{roleMeta.titleAr}</strong> ({roleMeta.actorName})
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${stMeta.badgeClass}`}
        >
          {stMeta.labelAr}
        </span>
      </div>

      {/* Deterministic Readiness Indicator */}
      <div
        data-testid="decision-readiness-box"
        className={`rounded-2xl border p-3.5 text-xs ${readinessBannerCls}`}
      >
        <div className="flex items-center gap-1.5 font-black">
          {readiness.readinessState === "BLOCKED_TECHNICAL" ? (
            <AlertOctagon className="h-4 w-4 text-rose-600" />
          ) : readiness.readinessState === "READY_WITH_SHORTAGE" ? (
            <AlertTriangle className="h-4 w-4 text-amber-700" />
          ) : (
            <ClipboardCheck className="h-4 w-4 text-[#0E6B4E]" />
          )}
          <span>{readiness.headlineAr}</span>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed">{readiness.summaryAr}</p>
      </div>

      {/* 4-Point Evidence Summary */}
      <div className="space-y-2 text-xs">
        <div className={`flex items-center justify-between rounded-xl border p-2.5 ${softBox}`}>
          <span className="text-stone-500">الفحص الفني</span>
          <strong
            className={
              tech.totalBlockingErrors > 0
                ? "text-rose-600"
                : tech.totalWarnings > 0
                  ? "text-amber-700"
                  : "text-[#0E6B4E]"
            }
          >
            {tech.totalBlockingErrors > 0
              ? `${tech.totalBlockingErrors} مانع`
              : tech.totalWarnings > 0
                ? `${tech.totalWarnings} تحذير`
                : "صالح 100%"}
          </strong>
        </div>

        <div className={`flex items-center justify-between rounded-xl border p-2.5 ${softBox}`}>
          <span className="text-stone-500">جاهزية المواد</span>
          <strong
            className={
              bom.shortageMaterialsCount > 0 ? "text-amber-700" : "text-[#0E6B4E]"
            }
          >
            {bom.overallLabelAr}
          </strong>
        </div>

        <div className={`flex items-center justify-between rounded-xl border p-2.5 ${softBox}`}>
          <span className="text-stone-500">الدفعة المقدمة</span>
          <strong
            className={
              payment.hasUnconfirmedCashWithRep
                ? "text-amber-700"
                : payment.confirmedPaidHalala > 0
                  ? "text-[#0E6B4E]"
                  : "text-stone-500"
            }
          >
            {payment.hasUnconfirmedCashWithRep
              ? "نقد معلق مع المندوب"
              : payment.confirmedPaidHalala > 0
                ? "دفعة مؤكدة"
                : "لا توجد دفعة مؤكدة"}
          </strong>
        </div>

        <div className={`flex items-center justify-between rounded-xl border p-2.5 ${softBox}`}>
          <span className="text-stone-500">مدة الانتظار</span>
          <strong>{formatQueueWaitDuration(order.enteredQueueAt)}</strong>
        </div>
      </div>

      {/* Blocking Reasons List */}
      {readiness.blockingReasonsAr.length > 0 && (
        <div className="space-y-1 rounded-2xl border border-rose-300 bg-rose-50/90 p-3 text-[11px] text-rose-950">
          <div className="font-black">أسباب منع الاعتماد / الإحالة:</div>
          {readiness.blockingReasonsAr.map((r, i) => (
            <div key={i}>• {r}</div>
          ))}
        </div>
      )}

      {/* Warnings List */}
      {readiness.warningReasonsAr.length > 0 && (
        <div className="space-y-1 rounded-2xl border border-amber-300 bg-amber-50/90 p-3 text-[11px] text-amber-950">
          <div className="font-black">تنبيهات وملاحظات قبل القرار:</div>
          {readiness.warningReasonsAr.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {/* Role-Specific Action Controls */}
      <div className="space-y-2.5 border-t border-stone-200 pt-3 dark:border-stone-800">
        {role === "coordinator" ? (
          <>
            {readiness.canCoordinatorStartReview && (
              <button
                type="button"
                data-testid="btn-coordinator-start-review"
                disabled={busy}
                onClick={() => void onStartReview()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d] disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                <span>بدء المراجعة الفنية</span>
              </button>
            )}

            {order.status === "IN_REVIEW" && (
              <button
                type="button"
                data-testid="btn-coordinator-forward"
                disabled={busy || !readiness.canCoordinatorForward}
                onClick={onOpenForwardModal}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ArrowUpLeft className="h-4 w-4" />
                <span>إحالة للاعتماد (لمدير المصنع)</span>
              </button>
            )}

            {readiness.canCoordinatorRequestCorrection && (
              <button
                type="button"
                data-testid="btn-coordinator-correction"
                disabled={busy}
                onClick={onOpenCorrectionModal}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-orange-400 bg-orange-50 px-4 py-2.5 text-xs font-extrabold text-orange-950 hover:bg-orange-100"
              >
                <RotateCcw className="h-4 w-4" />
                <span>طلب تصحيح</span>
              </button>
            )}

            {order.status === "AWAITING_APPROVAL" && onSwitchRole && (
              <div className="space-y-2 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3 text-[11px] text-emerald-950">
                <div className="font-black">
                  تمت إحالة الطلب لمدير المصنع — جاهز للاعتماد النهائي الآن
                </div>
                <button
                  type="button"
                  data-testid="btn-switch-to-manager"
                  onClick={() => onSwitchRole("factory_manager")}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d]"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>التبديل لدور مدير المصنع للاعتماد الآن</span>
                </button>
              </div>
            )}

            <div className="rounded-xl border border-stone-200/80 bg-stone-50/70 p-2.5 text-[10.5px] text-stone-500 dark:border-stone-800 dark:bg-stone-900">
              صلاحية منسق الطلبات تشمل بدء المراجعة، طلب التصحيح، والإحالة للاعتماد فقط؛ الاعتماد
              النهائي وتوليد أرقام الأبواب حصري لمدير المصنع.
            </div>
          </>
        ) : (
          <>
            {/* FACTORY MANAGER CONTROLS */}
            {readiness.canManagerApproveClean && (
              <button
                type="button"
                data-testid="btn-manager-approve-clean"
                disabled={busy}
                onClick={() => onOpenApproveModal(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-3 text-xs font-black text-white shadow-sm hover:bg-[#0a553d] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>اعتماد الطلب</span>
              </button>
            )}

            {readiness.canManagerApproveWithShortage && (
              <button
                type="button"
                data-testid="btn-manager-approve-shortage"
                disabled={busy}
                onClick={() => onOpenApproveModal(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-3 text-xs font-black text-white shadow-sm hover:bg-amber-700 disabled:opacity-50"
              >
                <ShieldAlert className="h-4 w-4" />
                <span>اعتماد مع تسجيل النقص</span>
              </button>
            )}

            {/* Explicit guard message when SUBMITTED or IN_REVIEW (with 1-click role switch!) */}
            {(order.status === "SUBMITTED" || order.status === "IN_REVIEW") && (
              <div
                data-testid="manager-needs-review-guard"
                className="space-y-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-[11px] font-bold text-sky-950"
              >
                <div>
                  {order.status === "SUBMITTED"
                    ? "لا يمكن اعتماد طلب «مرسل» مباشرة — يجب أن يكمل منسق الطلبات المراجعة الفنية ويحيله إلى «بانتظار الاعتماد» أولاً."
                    : "الطلب «قيد المراجعة» حالياً لدى منسق الطلبات — يجب إحالته إلى «بانتظار الاعتماد» قبل اعتماد مدير المصنع."}
                </div>
                {onSwitchRole && (
                  <button
                    type="button"
                    data-testid="btn-switch-to-coordinator"
                    onClick={() => onSwitchRole("coordinator")}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B87A3D] px-3 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#99612B]"
                  >
                    <UserCheck className="h-4 w-4" />
                    <span>التبديل لدور منسق الطلبات لإكمال المراجعة</span>
                  </button>
                )}
              </div>
            )}

            {/* Explicit guard when technical blocking error prevents shortage override */}
            {tech.totalBlockingErrors > 0 && order.status !== "APPROVED" && (
              <div
                data-testid="manager-tech-block-guard"
                className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-[11px] font-bold text-rose-950"
              >
                الاعتماد معطّل لوجود أخطاء فنية مانعة — لا يمكن تجاوزها حتى بخيار «اعتماد مع تسجيل
                النقص».
              </div>
            )}

            {readiness.canManagerReject && (
              <button
                type="button"
                data-testid="btn-manager-reject"
                disabled={busy}
                onClick={onOpenRejectModal}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-900 hover:bg-rose-100"
              >
                <Ban className="h-4 w-4" />
                <span>رفض الطلب (قرار إداري)</span>
              </button>
            )}
          </>
        )}

        {/* Already Approved Actions (View Success / Create WO / Export JSON / Duplicate Guard check) */}
        {order.status === "APPROVED" && (
          <div className="space-y-2 pt-1">
            <Link
              href={`/work-orders?createFor=${encodeURIComponent(order.orderCode)}`}
              data-testid="approval-panel-create-wo-link"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d]"
            >
              <Factory className="h-4 w-4" />
              <span>إنشاء أمر تشغيل للإنتاج (24)</span>
            </Link>

            <button
              type="button"
              data-testid="btn-view-approved-artifacts"
              onClick={onOpenSuccessDetails}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-stone-800"
            >
              <FileCheck2 className="h-4 w-4 text-[#E5B176]" />
              <span>عرض ملخص الاعتماد وملصقات QR وأمر الصرف</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <Link
                href={buildDocumentsCenterUrl({
                  orderId: order.orderCode,
                  doc: "work_order",
                })}
                data-testid="approval-panel-open-work-order-link"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2 text-[11px] font-extrabold text-white hover:bg-[#0a553d]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>أمر التشغيل (09)</span>
              </Link>
              <Link
                href={buildDocumentsCenterUrl({
                  orderId: order.orderCode,
                  doc: "qr_labels",
                })}
                data-testid="approval-panel-open-qr-labels-link"
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-2 text-[11px] font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>ملصقات QR (09)</span>
              </Link>
            </div>

            <Link
              href={buildDocumentsCenterUrl({
                orderId: order.orderCode,
                doc: "material_issue",
              })}
              data-testid="approval-panel-open-material-issue-link"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-[11px] font-bold hover:border-[#0E6B4E] dark:border-stone-700"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#0E6B4E]" />
              <span>فتح أمر صرف المواد في الشاشة 09</span>
            </Link>

            <button
              type="button"
              data-testid="btn-export-approval-json"
              onClick={onExportJson}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-4 py-2 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير بيانات الاعتماد JSON</span>
            </button>

            {role === "factory_manager" && (
              <button
                type="button"
                data-testid="btn-test-duplicate-approval"
                disabled={busy}
                onClick={() => void onAttemptDuplicateApprovalTest()}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-300 px-3 py-1.5 text-[11px] font-bold text-stone-500 hover:border-rose-400 hover:text-rose-700 dark:border-stone-700"
              >
                <span>اختبار منع تكرار الاعتماد (السيناريو 8)</span>
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
