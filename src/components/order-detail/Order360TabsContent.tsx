"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileDiff,
  FileEdit,
  FileText,
  History,
  Lock,
  Paperclip,
  Printer,
  QrCode,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { MiniDoorThumbnail } from "@/components/configurator/MiniDoorThumbnail";
import {
  CPQ_COLORS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  formatSarFromHalala,
} from "@/domain/cpq/config";
import { buildDocumentsCenterUrl } from "@/domain/documents/config";
import type { DocumentTabKey } from "@/domain/documents/types";
import { formatRiyadhDateTime, formatRiyadhShortDate } from "@/domain/orders/constants";
import {
  NOTIFICATION_STATUS_META,
  ORDER_DETAIL_ROLE_PERMISSIONS,
  PAYMENT_STATUS_META,
  REVISION_STATUS_META,
} from "@/domain/order-detail/constants";
import type {
  AuditCategory,
  Order360Attachment,
  Order360DerivedMetrics,
  Order360Dto,
  Order360Payment,
  Order360Revision,
  OrderDetailRoleKey,
  OrderDetailTabKey,
} from "@/domain/order-detail/types";

interface Props {
  activeTab: OrderDetailTabKey;
  order: Order360Dto;
  metrics: Order360DerivedMetrics;
  role: OrderDetailRoleKey;
  darkMode: boolean;
  busy: boolean;
  onOpenRevisionModal: () => void;
  onOpenPaymentModal: () => void;
  onConfirmPayment: (paymentRef: string, noteAr: string) => Promise<void>;
  onSimulateNotification: (payload: {
    notificationId?: string;
    titleAr?: string;
    channel?: "WhatsApp" | "البريد الإلكتروني" | "إشعار البوابة";
    messageBodyAr?: string;
  }) => Promise<void>;
  onAddAttachment: (file: File, kindAr: string, lineId: string | null) => Promise<void>;
  onDeleteAttachment: (attachmentId: string) => Promise<void>;
  localAttachmentUrls: Record<string, string>;
}

const AUDIT_CATEGORY_LABELS: Record<AuditCategory | "ALL", string> = {
  ALL: "الكل",
  status: "الحالة والاعتماد",
  production: "الإنتاج",
  payment: "المدفوعات",
  revision: "المراجعات",
  quality: "الجودة",
  stock: "المخزون",
  document: "المستندات والإشعارات",
  comment: "التعليقات الداخلية",
};

export function Order360TabsContent({
  activeTab,
  order,
  metrics,
  role,
  darkMode,
  busy,
  onOpenRevisionModal,
  onOpenPaymentModal,
  onConfirmPayment,
  onSimulateNotification,
  onAddAttachment,
  onDeleteAttachment,
  localAttachmentUrls,
}: Props) {
  const perms = ORDER_DETAIL_ROLE_PERMISSIONS[role];

  // Tab 2: Specs version viewer
  const [selectedSpecVersionId, setSelectedSpecVersionId] = useState<string>(
    order.approvedSpec.activeVersion.versionId
  );

  // Tab 3: Local Side-by-Side Diff modal
  const [diffRevision, setDiffRevision] = useState<Order360Revision | null>(null);

  // Tab 4: Confirm payment modal
  const [confirmPayTarget, setConfirmPayTarget] = useState<Order360Payment | null>(null);
  const [confirmPayNote, setConfirmPayNote] = useState("");

  // Tab 5: Local attachment upload + preview lightbox
  const [uploadKind, setUploadKind] = useState("مستند فني / صورة موقع");
  const [uploadLineId, setUploadLineId] = useState<string>("");
  const [previewAttachment, setPreviewAttachment] = useState<Order360Attachment | null>(null);

  // Tab 6: QR Labels modal & Account Statement modal
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [statementModalOpen, setStatementModalOpen] = useState(false);

  // Tab 7: Notification copy + compose
  const [copiedNotifId, setCopiedNotifId] = useState<string | null>(null);
  const [newNotifTitle, setNewNotifTitle] = useState("");
  const [newNotifBody, setNewNotifBody] = useState("");

  // Tab 8: Audit filter + search
  const [auditCategory, setAuditCategory] = useState<AuditCategory | "ALL">("ALL");
  const [auditQuery, setAuditQuery] = useState("");

  useEffect(() => {
    const hasOpenModal = Boolean(
      diffRevision ||
        confirmPayTarget ||
        previewAttachment ||
        qrModalOpen ||
        statementModalOpen
    );
    if (!hasOpenModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDiffRevision(null);
        setConfirmPayTarget(null);
        setPreviewAttachment(null);
        setQrModalOpen(false);
        setStatementModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [diffRevision, confirmPayTarget, previewAttachment, qrModalOpen, statementModalOpen]);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const allSpecVersions = useMemo(
    () => [order.approvedSpec.activeVersion, ...order.approvedSpec.previousVersions],
    [order.approvedSpec]
  );

  const displayedSpecVersion =
    allSpecVersions.find((v) => v.versionId === selectedSpecVersionId) ??
    order.approvedSpec.activeVersion;

  const filteredAudit = useMemo(() => {
    const q = auditQuery.trim().toLowerCase();
    return order.auditEvents.filter((ev) => {
      if (auditCategory !== "ALL" && ev.category !== auditCategory) return false;
      if (
        q &&
        !ev.titleAr.toLowerCase().includes(q) &&
        !ev.descriptionAr.toLowerCase().includes(q) &&
        !ev.actorName.toLowerCase().includes(q) &&
        !(ev.entityRef ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [order.auditEvents, auditCategory, auditQuery]);

  const handleCopyNotif = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore in headless test
    }
    setCopiedNotifId(id);
    setTimeout(() => setCopiedNotifId(null), 1600);
  };

  // =========================================================================
  // TAB 2: APPROVED SPECIFICATIONS (FROZEN SNAPSHOT + HISTORICAL VERSIONS)
  // =========================================================================
  if (activeTab === "specs") {
    return (
      <div className="space-y-4" data-testid="tab-panel-specs">
        {/* Immutable Snapshot Banner */}
        <div className="rounded-2xl border border-emerald-400 bg-emerald-50/90 p-4 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-100">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2.5">
              <Lock className="mt-0.5 h-5 w-5 shrink-0 text-[#0E6B4E]" />
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-black">
                  <span data-testid="frozen-spec-badge">
                    لقطة معتمدة — غير قابلة للتعديل المباشر
                  </span>
                  <span
                    dir="ltr"
                    data-testid="active-spec-version-id"
                    className="rounded-md bg-[#0E6B4E] px-2 py-0.5 font-mono text-[11px] font-bold text-white"
                  >
                    {displayedSpecVersion.versionId} ({displayedSpecVersion.revisionCode})
                  </span>
                  {displayedSpecVersion.status === "SUPERSEDED" && (
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-950">
                      نسخة تاريخية مستبدلة (للقراءة فقط)
                    </span>
                  )}
                </div>
                <p className="leading-relaxed">
                  {displayedSpecVersion.effectiveNoteAr} · اعتُمدت بواسطة:{" "}
                  <strong>{displayedSpecVersion.approvedBy}</strong> (
                  {formatRiyadhDateTime(displayedSpecVersion.approvedAt)})
                </p>
              </div>
            </div>

            {perms.canCreateRevision && (
              <button
                type="button"
                onClick={onOpenRevisionModal}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#171412] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-stone-800"
              >
                <FileEdit className="h-3.5 w-3.5 text-[#E5B176]" />
                <span>طلب تعديل عبر مراجعة رسمية</span>
              </button>
            )}
          </div>

          {/* Version History Switcher */}
          {allSpecVersions.length > 1 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-emerald-300/60 pt-3 dark:border-emerald-800/60">
              <span className="font-bold">إصدارات اللقطة المحفوظة:</span>
              {allSpecVersions.map((ver) => (
                <button
                  key={ver.versionId}
                  type="button"
                  data-testid={`spec-version-btn-${ver.versionId}`}
                  onClick={() => setSelectedSpecVersionId(ver.versionId)}
                  className={`rounded-xl border px-3 py-1 text-[11px] font-extrabold transition ${
                    displayedSpecVersion.versionId === ver.versionId
                      ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                      : "border-emerald-300 bg-white text-emerald-950 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-stone-900 dark:text-emerald-100"
                  }`}
                >
                  {ver.versionId} ({ver.revisionCode}){" "}
                  {ver.status === "ACTIVE" ? "• الفعالة" : "• سابقة"}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Frozen Line Items Cards */}
        <div className="space-y-3">
          {displayedSpecVersion.lines.map((line) => {
            const colorMeta = CPQ_COLORS[line.configuration.color];
            const modelMeta = CPQ_MODELS[line.configuration.model];
            const lockMeta = CPQ_LOCK_OPTIONS[line.configuration.lockType];
            return (
              <div
                key={line.lineId}
                data-testid={`spec-line-${line.lineId}`}
                className={`rounded-2xl border p-4 shadow-sm ${cardCls}`}
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                  <div className="shrink-0">
                    <MiniDoorThumbnail config={line.configuration} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#171412] px-2.5 py-0.5 font-mono text-xs font-black text-white">
                          {line.lineId}
                        </span>
                        <span className="text-sm font-black">
                          {modelMeta?.nameAr ?? line.configuration.model}
                        </span>
                        <span className="rounded-full bg-[#B87A3D]/15 px-2.5 py-0.5 text-[11px] font-extrabold text-[#9A6027] dark:text-[#E5B176]">
                          الكمية: {line.quantity} باب
                        </span>
                      </div>
                      <div className="text-left">
                        <div dir="ltr" className="font-mono text-sm font-black text-[#0E6B4E]">
                          {formatSarFromHalala(line.lineTotalHalala)}
                        </div>
                        <div className="text-[10.5px] text-stone-500">
                          سعر الباب: {formatSarFromHalala(line.unitTotalHalala)}
                        </div>
                      </div>
                    </div>

                    <div className={`grid grid-cols-2 gap-2 rounded-xl border p-3 sm:grid-cols-4 ${softBox}`}>
                      <div>
                        <span className="text-stone-500">عرض × ارتفاع الفتحة:</span>
                        <div dir="ltr" className="font-mono font-bold">
                          {line.configuration.openingWidthMm} ×{" "}
                          {line.configuration.openingHeightMm} مم
                        </div>
                      </div>
                      <div>
                        <span className="text-stone-500">سماكة الجدار:</span>
                        <div dir="ltr" className="font-mono font-bold">
                          {line.configuration.wallThicknessMm} مم
                        </div>
                      </div>
                      <div>
                        <span className="text-stone-500">اللون والكسوة:</span>
                        <div className="font-bold">
                          {colorMeta?.nameAr ?? line.configuration.color}
                        </div>
                      </div>
                      <div>
                        <span className="text-stone-500">القفل والمفصلات:</span>
                        <div className="font-bold">
                          {lockMeta?.nameAr ?? line.configuration.lockType} ·{" "}
                          {line.configuration.hingeSide === "right" ? "يمين" : "يسار"}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-600 dark:text-stone-300">
                      <span>الموقع: {line.locationNote || "—"}</span>
                      {line.notes && <span>ملاحظات فنية: {line.notes}</span>}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // TAB 3: REVISIONS & LOCAL SIDE-BY-SIDE DIFF MODAL
  // =========================================================================
  if (activeTab === "revisions") {
    return (
      <div className="space-y-4" data-testid="tab-panel-revisions">
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${cardCls}`}>
          <div className="space-y-0.5 text-xs">
            <h2 className="text-sm font-black">سجل المراجعات الرسمية ({order.revisions.length})</h2>
            <p className="text-stone-500">
              فتح مراجعة جديدة يُنشئ طلباً للمراجعة والتقييم دون تعديل لقطة المواصفات المعتمدة الحالية (
              <span dir="ltr" className="font-mono font-bold">
                {order.approvedSpec.activeVersion.versionId}
              </span>
              ).
            </p>
          </div>
          {perms.canCreateRevision && (
            <button
              type="button"
              data-testid="tab-create-revision-btn"
              onClick={onOpenRevisionModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
            >
              <FileEdit className="h-4 w-4" />
              <span>فتح مراجعة جديدة</span>
            </button>
          )}
        </div>

        {order.revisions.length === 0 ? (
          <div className={`rounded-2xl border p-8 text-center text-xs text-stone-500 ${cardCls}`}>
            لا توجد مراجعات مسجلة على هذا الطلب حتى الآن.
          </div>
        ) : (
          <div className="space-y-3">
            {order.revisions.map((rev) => (
              <div
                key={rev.revisionCode}
                data-testid={`revision-card-${rev.revisionCode}`}
                className={`rounded-2xl border p-4 shadow-sm ${cardCls}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span dir="ltr" className="rounded-lg bg-[#171412] px-2.5 py-0.5 font-mono text-xs font-black text-white">
                        {rev.revisionCode}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${REVISION_STATUS_META[rev.status].badgeClass}`}
                      >
                        {REVISION_STATUS_META[rev.status].labelAr}
                      </span>
                      <span className="text-[11px] text-stone-500">
                        البنود المتأثرة: {rev.affectedLineIds.join("، ")}
                      </span>
                    </div>
                    <div className="text-sm font-black">{rev.reasonAr}</div>
                    <p className="text-stone-600 dark:text-stone-300">{rev.descriptionAr}</p>
                    <div className="text-[11px] text-stone-500">
                      أنشئت بواسطة: {rev.createdBy} · {formatRiyadhDateTime(rev.createdAt)}
                      {rev.decisionBy && ` · قرار الاعتماد: ${rev.decisionBy}`}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid={`compare-revision-btn-${rev.revisionCode}`}
                    onClick={() => setDiffRevision(rev)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3.5 py-2 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
                  >
                    <FileDiff className="h-4 w-4" />
                    <span>مقارنة التعديلات (قبل / بعد)</span>
                  </button>
                </div>

                <div className={`mt-3 rounded-xl border p-3 text-[11px] ${softBox}`}>
                  <strong className="text-[#0E6B4E]">الأثر الإنتاجي والمواد: </strong>
                  <span>{rev.productionImpactAr}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Local Side-by-Side Diff Modal */}
        {diffRevision && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`مقارنة المراجعة ${diffRevision.revisionCode}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
            onClick={() => setDiffRevision(null)}
            data-testid="revision-diff-modal"
          >
            <div
              className={`w-full max-w-3xl rounded-3xl border p-5 shadow-2xl ${cardCls}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
                <div>
                  <h3 className="text-sm font-black">
                    مقارنة الفروقات المحلية — المراجعة {diffRevision.revisionCode}
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    مقارنة مباشرة قبل / بعد داخل تفاصيل الطلب (شاشة مقارنة المراجعات المتخصصة 08 ستُضاف لاحقاً)
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="close-revision-diff-btn"
                  onClick={() => setDiffRevision(null)}
                  className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-2.5 text-xs">
                {diffRevision.diffs.map((d, i) => (
                  <div
                    key={i}
                    className="grid gap-2 rounded-2xl border border-stone-200 p-3 sm:grid-cols-3 dark:border-stone-700"
                  >
                    <div>
                      <span className="rounded bg-[#171412] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {d.lineId}
                      </span>
                      <div className="mt-1 font-extrabold">{d.fieldAr}</div>
                      <div className="mt-0.5 text-[10.5px] text-stone-500">{d.impactNoteAr}</div>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-2.5 text-rose-950">
                      <div className="text-[10px] font-bold text-rose-700">قبل التعديل</div>
                      <div className="mt-1 font-black">{d.beforeValueAr}</div>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-2.5 text-emerald-950">
                      <div className="text-[10px] font-bold text-emerald-700">بعد التعديل</div>
                      <div className="mt-1 font-black">{d.afterValueAr}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // TAB 4: PAYMENTS LEDGER & FACTORY MANAGER CONFIRMATION
  // =========================================================================
  if (activeTab === "payments") {
    return (
      <div className="space-y-4" data-testid="tab-panel-payments">
        {/* Financial Cards Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className={`rounded-2xl border p-4 ${cardCls}`}>
            <div className="text-[11px] font-semibold text-stone-500">إجمالي الطلب (شامل الضريبة 15%)</div>
            <div dir="ltr" className="mt-1 font-mono text-lg font-black">
              {formatSarFromHalala(metrics.totalHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-4 ${cardCls}`}>
            <div className="text-[11px] font-semibold text-stone-500">الدفعات المؤكد استلامها فقط</div>
            <div
              dir="ltr"
              data-testid="payments-confirmed-total"
              className="mt-1 font-mono text-lg font-black text-[#0E6B4E]"
            >
              {formatSarFromHalala(metrics.confirmedPaidHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-amber-950`}>
            <div className="text-[11px] font-bold">الدفعات المعلقة (غير مخصومة من المتبقي)</div>
            <div
              dir="ltr"
              data-testid="payments-pending-total"
              className="mt-1 font-mono text-lg font-black text-amber-800"
            >
              {formatSarFromHalala(metrics.pendingPaymentsHalala)}
            </div>
          </div>
          <div className={`rounded-2xl border p-4 ${cardCls}`}>
            <div className="text-[11px] font-semibold text-stone-500">الرصيد المتبقي المؤكد</div>
            <div
              dir="ltr"
              data-testid="payments-outstanding-balance"
              className="mt-1 font-mono text-lg font-black text-rose-700 dark:text-rose-400"
            >
              {formatSarFromHalala(metrics.outstandingBalanceHalala)}
            </div>
          </div>
        </div>

        {/* Payments Action Bar */}
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${cardCls}`}>
          <div className="text-xs">
            <div className="font-black">سجل دفعات الطلب ({order.payments.length})</div>
            <p className="mt-0.5 text-stone-500">
              القاعدة المالية الصارمة: الدفعات النقدية مع المندوب أو بانتظار التحقق لا تُخصم من
              الرصيد المتبقي المؤكد حتى يؤكد مدير المصنع الاستلام الفعلي.
            </p>
          </div>
          {perms.canRecordPayment && (
            <button
              type="button"
              data-testid="tab-record-payment-btn"
              onClick={onOpenPaymentModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
            >
              <CreditCard className="h-4 w-4" />
              <span>تسجيل دفعة جديدة</span>
            </button>
          )}
        </div>

        {/* Payments List */}
        {order.payments.length === 0 ? (
          <div className={`rounded-2xl border p-8 text-center text-xs text-stone-500 ${cardCls}`}>
            لا توجد دفعات مسجلة لهذا الطلب حتى الآن.
          </div>
        ) : (
          <div className="space-y-3">
            {order.payments.map((pay) => {
              const canConfirmThis =
                perms.canConfirmPayment &&
                (pay.status === "PENDING_VERIFICATION" || pay.status === "RECORDED");

              return (
                <div
                  key={pay.paymentRef}
                  data-testid={`payment-row-${pay.paymentRef}`}
                  className={`rounded-2xl border p-4 shadow-sm ${cardCls}`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span dir="ltr" className="font-mono text-sm font-black">
                          {pay.paymentRef}
                        </span>
                        <span
                          data-testid={`payment-status-${pay.paymentRef}`}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${PAYMENT_STATUS_META[pay.status].badgeClass}`}
                        >
                          {PAYMENT_STATUS_META[pay.status].labelAr}
                        </span>
                        <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                          {pay.methodLabelAr}
                        </span>
                      </div>

                      <div className="text-[11px] text-stone-500">
                        سُجلت بواسطة: <strong>{pay.recordedBy}</strong> ·{" "}
                        {formatRiyadhDateTime(pay.recordedAt)}
                        {pay.confirmedBy && (
                          <span className="mr-2 font-bold text-[#0E6B4E]">
                            · أُكد الاستلام بواسطة {pay.confirmedBy} (
                            {formatRiyadhDateTime(pay.confirmedAt)})
                          </span>
                        )}
                      </div>
                      {pay.notesAr && (
                        <p className="text-stone-600 dark:text-stone-300">{pay.notesAr}</p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                      <div dir="ltr" className="font-mono text-lg font-black">
                        {formatSarFromHalala(pay.amountHalala)}
                      </div>

                      {canConfirmThis ? (
                        <button
                          type="button"
                          data-testid={`confirm-payment-btn-${pay.paymentRef}`}
                          disabled={busy}
                          onClick={() => {
                            setConfirmPayTarget(pay);
                            setConfirmPayNote("");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0a553d]"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>تأكيد استلام الدفعة</span>
                        </button>
                      ) : pay.status === "PENDING_VERIFICATION" && !perms.canConfirmPayment ? (
                        <span className="text-[10.5px] font-bold text-amber-700">
                          تأكيد الاستلام متاح لمدير المصنع فقط
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Confirm Payment Modal */}
        {confirmPayTarget && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
            onClick={() => setConfirmPayTarget(null)}
            data-testid="confirm-payment-modal"
          >
            <div
              className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl ${cardCls}`}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-black">
                تأكيد استلام الدفعة {confirmPayTarget.paymentRef}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-stone-600 dark:text-stone-300">
                سيؤدي تأكيد الاستلام إلى اعتماد مبلغ{" "}
                <strong dir="ltr" className="font-mono text-[#0E6B4E]">
                  {formatSarFromHalala(confirmPayTarget.amountHalala)}
                </strong>{" "}
                ضمن المدفوعات المؤكدة، وخصمه فوراً من الرصيد غير المسدد المؤكد في الترويسة وسجل
                المدفوعات وتوثيقه في سجل العمليات.
              </p>

              <div className="mt-3">
                <label className="text-[11px] font-bold">ملاحظة التأكيد (اختياري)</label>
                <input
                  type="text"
                  value={confirmPayNote}
                  onChange={(e) => setConfirmPayNote(e.target.value)}
                  placeholder="مثل: تم استلام النقدية في صندوق المصنع وإصدار سند قبض"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputCls}`}
                />
              </div>

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmPayTarget(null)}
                  className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold dark:border-stone-700"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  data-testid="confirm-payment-submit-btn"
                  disabled={busy}
                  onClick={async () => {
                    const targetRef = confirmPayTarget.paymentRef;
                    await onConfirmPayment(targetRef, confirmPayNote);
                    setConfirmPayTarget(null);
                  }}
                  className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
                >
                  تأكيد الاستلام النهائي
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // TAB 5: ATTACHMENTS (HONEST MISSING DEMO STATE + REAL LOCAL UPLOAD)
  // =========================================================================
  if (activeTab === "attachments") {
    return (
      <div className="space-y-4" data-testid="tab-panel-attachments">
        {perms.canManageAttachments && (
          <div className={`rounded-2xl border p-4 ${cardCls}`}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="grid flex-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-bold text-stone-500">تصنيف المرفق الجديد</label>
                  <input
                    type="text"
                    value={uploadKind}
                    onChange={(e) => setUploadKind(e.target.value)}
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-stone-500">ربط ببند محدد (اختياري)</label>
                  <select
                    value={uploadLineId}
                    onChange={(e) => setUploadLineId(e.target.value)}
                    className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                  >
                    <option value="">على مستوى الطلب بالكامل</option>
                    {order.lines.map((l) => (
                      <option key={l.lineId} value={l.lineId}>
                        {l.lineId} — {l.configuration.model}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]">
                <Upload className="h-4 w-4" />
                <span>إضافة مرفق محلي (صورة / PDF)</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  data-testid="attachment-file-input"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      await onAddAttachment(file, uploadKind, uploadLineId || null);
                      e.target.value = "";
                    }
                  }}
                />
              </label>
            </div>
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-2">
          {order.attachments.map((att) => {
            const localUrl = localAttachmentUrls[att.fileName] ?? localAttachmentUrls[att.id];
            const hasRealPreview = Boolean(localUrl);
            return (
              <div
                key={att.id}
                data-testid={`attachment-card-${att.id}`}
                className={`rounded-2xl border p-4 shadow-sm ${cardCls}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span dir="ltr" className="truncate font-mono font-black">
                        {att.fileName}
                      </span>
                      {att.protectedApproved && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-900">
                          <Lock className="h-2.5 w-2.5" /> محمي بعد الاعتماد
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-stone-600 dark:text-stone-300">
                      {att.kindAr} {att.lineId ? `· ${att.lineId}` : ""}
                    </div>
                    <div className="text-[11px] text-stone-500">
                      الحجم: {(att.sizeBytes / 1024).toFixed(0)} KB · أُضيف بواسطة: {att.addedBy} ·{" "}
                      {formatRiyadhShortDate(att.addedAt)}
                    </div>
                  </div>
                </div>

                {/* Honest Preview State */}
                <div className={`mt-3 rounded-xl border p-2.5 text-[11px] ${softBox}`}>
                  {hasRealPreview ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0E6B4E]">
                        ملف محلي متاح للمعاينة والتنزيل في الجلسة الحالية
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewAttachment(att)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#171412] px-2.5 py-1 text-[11px] font-bold text-white"
                        >
                          <Eye className="h-3 w-3" /> معاينة
                        </button>
                        <a
                          href={localUrl}
                          download={att.fileName}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-bold"
                        >
                          <Download className="h-3 w-3" /> تنزيل
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 text-stone-500">
                      <span>الملف غير متاح للمعاينة في النموذج التجريبي.</span>
                      <span className="rounded bg-stone-200 px-2 py-0.5 text-[10px] font-bold text-stone-700">
                        بيانات وصفية فقط
                      </span>
                    </div>
                  )}
                </div>

                {perms.canManageAttachments && !att.protectedApproved && (
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteAttachment(att.id)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف المرفق</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Local Attachment Lightbox Modal */}
        {previewAttachment && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            onClick={() => setPreviewAttachment(null)}
          >
            <div
              className={`w-full max-w-2xl rounded-3xl border p-4 shadow-2xl ${cardCls}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-center justify-between">
                <span dir="ltr" className="font-mono text-xs font-black">
                  {previewAttachment.fileName}
                </span>
                <button type="button" onClick={() => setPreviewAttachment(null)}>
                  <X className="h-5 w-5" />
                </button>
              </div>
              {previewAttachment.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={localAttachmentUrls[previewAttachment.fileName]}
                  alt={previewAttachment.fileName}
                  className="max-h-[70vh] w-full rounded-xl object-contain"
                />
              ) : (
                <iframe
                  src={localAttachmentUrls[previewAttachment.fileName]}
                  title={previewAttachment.fileName}
                  className="h-[65vh] w-full rounded-xl border"
                />
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // TAB 6: DOCUMENTS CENTER (REAL SCANNABLE QR LABELS + ACCOUNT STATEMENT)
  // =========================================================================
  if (activeTab === "documents") {
    return (
      <div className="space-y-4" data-testid="tab-panel-documents">
        <div className="grid gap-3 md:grid-cols-2">
          {order.documents.map((doc) => (
            <div
              key={doc.id}
              data-testid={`doc-card-${doc.docType}`}
              className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm ${cardCls}`}
            >
              <div className="space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 font-black text-sm">
                    {doc.docType === "qr_labels" ? (
                      <QrCode className="h-5 w-5 text-[#0E6B4E]" />
                    ) : (
                      <FileText className="h-5 w-5 text-[#B87A3D]" />
                    )}
                    <span>{doc.titleAr}</span>
                  </div>
                  <span dir="ltr" className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[10.5px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-200">
                    {doc.referenceCode}
                  </span>
                </div>
                <p className="leading-relaxed text-stone-600 dark:text-stone-300">
                  {doc.summaryAr}
                </p>
                <div className="text-[11px] font-semibold text-[#0E6B4E]">
                  الحالة: {doc.statusAr} · {formatRiyadhShortDate(doc.createdAt)}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={buildDocumentsCenterUrl({
                    orderId: order.orderCode,
                    doc: doc.docType as DocumentTabKey,
                  })}
                  data-testid={`open-doc-center-${doc.docType}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>فتح في مركز المستندات والطباعة (09)</span>
                </Link>

                {doc.docType === "qr_labels" && (
                  <button
                    type="button"
                    data-testid="open-qr-labels-modal-btn"
                    onClick={() => setQrModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3.5 py-2 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
                  >
                    <QrCode className="h-4 w-4" />
                    <span>معاينة وطباعة ملصقات QR ({order.doorUnits.length})</span>
                  </button>
                )}

                {doc.docType === "account_statement" && (
                  <button
                    type="button"
                    data-testid="open-account-statement-btn"
                    onClick={() => setStatementModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-stone-800"
                  >
                    <Eye className="h-4 w-4 text-[#E5B176]" />
                    <span>معاينة وطباعة كشف الحساب</span>
                  </button>
                )}

                {doc.linkedRoute && (
                  <Link
                    href={doc.linkedRoute}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3.5 py-2 text-xs font-extrabold text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>فتح في شاشة أوامر التشغيل (24)</span>
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* REAL SCANNABLE QR LABELS MODAL */}
        {qrModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="ملصقات QR للأبواب"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setQrModalOpen(false)}
            data-testid="qr-labels-modal"
          >
            <div
              className={`flex max-h-[88vh] w-full max-w-4xl flex-col rounded-3xl border shadow-2xl ${cardCls}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
                <div>
                  <h3 className="text-sm font-black">
                    ملصقات QR الحقيقية للأبواب الفردية — {order.orderCode} ({order.doorUnits.length} ملصقاً)
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    رموز QR فعلية قابلة للمسح الضوئي (مُولّدة عبر مكتبة qrcode على الخادم)
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-xs font-extrabold text-white"
                  >
                    <Printer className="h-3.5 w-3.5" /> طباعة الملصقات
                  </button>
                  <button
                    type="button"
                    data-testid="close-qr-modal-btn"
                    onClick={() => setQrModalOpen(false)}
                    className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
                {order.doorUnits.map((door) => (
                  <div
                    key={door.doorCode}
                    data-testid={`qr-label-${door.doorCode}`}
                    className="flex items-center gap-3 rounded-2xl border border-stone-300 bg-white p-3 text-[#171412]"
                  >
                    <div
                      className="h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-stone-200 bg-white p-1"
                      dangerouslySetInnerHTML={{
                        __html: door.qrSvg ?? "",
                      }}
                    />
                    <div className="min-w-0 space-y-1 text-[11px]">
                      <div className="text-[9.5px] font-black text-[#0E6B4E]">
                        SINDEAN WPC FACTORY
                      </div>
                      <div dir="ltr" className="font-mono text-xs font-black">
                        {door.doorCode}
                      </div>
                      <div dir="ltr" className="font-mono text-[10px] text-stone-600">
                        {order.orderCode} · {door.lineId}
                      </div>
                      <div className="font-bold">
                        {door.modelCode} · {door.colorNameAr}
                      </div>
                      <div dir="ltr" className="font-mono text-[10.5px] text-stone-600">
                        {door.widthMm}×{door.heightMm} مم
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* LIVE ACCOUNT STATEMENT MODAL */}
        {statementModalOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setStatementModalOpen(false)}
            data-testid="account-statement-modal"
          >
            <div
              className={`w-full max-w-2xl rounded-3xl border p-5 shadow-2xl ${cardCls}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
                <div>
                  <h3 className="text-sm font-black">كشف الحساب المالي — {order.orderCode}</h3>
                  <p className="text-[11px] text-stone-500">
                    العميل: {order.customer.name} · متطابق 100% مع الترويسة وسجل المدفوعات
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatementModalOpen(false)}
                  className="rounded-lg p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className={`space-y-1.5 rounded-2xl border p-4 ${softBox}`}>
                  <div className="flex justify-between">
                    <span>المجموع قبل الضريبة</span>
                    <span dir="ltr" className="font-mono font-bold">
                      {formatSarFromHalala(metrics.subtotalHalala)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>ضريبة القيمة المضافة (15%)</span>
                    <span dir="ltr" className="font-mono font-bold">
                      {formatSarFromHalala(metrics.vatHalala)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-stone-300 pt-2 font-black dark:border-stone-700">
                    <span>إجمالي الطلب المستحق</span>
                    <span dir="ltr" className="font-mono">
                      {formatSarFromHalala(metrics.totalHalala)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#0E6B4E]">
                    <span>إجمالي الدفعات المؤكد استلامها فقط</span>
                    <span dir="ltr" className="font-mono font-bold">
                      - {formatSarFromHalala(metrics.confirmedPaidHalala)}
                    </span>
                  </div>
                  <div className="flex justify-between text-amber-700">
                    <span>دفعات معلقة قيد التحقق (لا تُخصم)</span>
                    <span dir="ltr" className="font-mono font-bold">
                      {formatSarFromHalala(metrics.pendingPaymentsHalala)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-stone-300 pt-2 text-sm font-black text-rose-700 dark:border-stone-700 dark:text-rose-400">
                    <span>الرصيد غير المسدد المؤكد</span>
                    <span dir="ltr" className="font-mono">
                      {formatSarFromHalala(metrics.outstandingBalanceHalala)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <Link
                    href={buildDocumentsCenterUrl({
                      orderId: order.orderCode,
                      doc: "account_statement",
                    })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-[#0E6B4E] hover:bg-[#0E6B4E]/10"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> فتح كشف الحساب في الشاشة 09
                  </Link>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
                  >
                    <Printer className="h-4 w-4" /> طباعة كشف الحساب
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // TAB 7: CUSTOMER NOTIFICATIONS (HONEST DEMO SIMULATION)
  // =========================================================================
  if (activeTab === "notifications") {
    return (
      <div className="space-y-4" data-testid="tab-panel-notifications">
        <div className="flex items-start gap-2.5 rounded-2xl border border-sky-300 bg-sky-50/90 p-3.5 text-xs text-sky-950">
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
          <div>
            <strong>محاكاة إشعارات العميل:</strong> جميع الإشعارات أدناه مُدارة كمحاكاة توثيقية داخل
            المنصة ولا يتم إرسال رسائل واتساب أو بريد خارجي فعلي عند الضغط على «محاكاة الإرسال».
          </div>
        </div>

        {perms.canSimulateNotification && (
          <div className={`rounded-2xl border p-4 text-xs ${cardCls}`}>
            <div className="font-black">إنشاء ومحاكاة إشعار جديد للعميل</div>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
              <input
                type="text"
                value={newNotifTitle}
                onChange={(e) => setNewNotifTitle(e.target.value)}
                placeholder="عنوان الإشعار (مثل: تحديث موعد التسليم)"
                className={`rounded-xl border px-3 py-2 text-xs ${inputCls}`}
              />
              <button
                type="button"
                disabled={busy || !newNotifBody.trim()}
                onClick={async () => {
                  await onSimulateNotification({
                    titleAr: newNotifTitle || `تحديث الطلب ${order.orderCode}`,
                    channel: "WhatsApp",
                    messageBodyAr: newNotifBody,
                  });
                  setNewNotifTitle("");
                  setNewNotifBody("");
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white hover:bg-[#0a553d] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>محاكاة إرسال الإشعار وتوثيقه</span>
              </button>
            </div>
            <textarea
              rows={2}
              value={newNotifBody}
              onChange={(e) => setNewNotifBody(e.target.value)}
              placeholder="نص الرسالة المقترحة للعميل..."
              className={`mt-2.5 w-full rounded-xl border p-2.5 text-xs ${inputCls}`}
            />
          </div>
        )}

        <div className="space-y-3">
          {order.customerNotifications.map((n) => (
            <div
              key={n.id}
              data-testid={`notif-card-${n.id}`}
              className={`rounded-2xl border p-4 text-xs shadow-sm ${cardCls}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-black">{n.titleAr}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${NOTIFICATION_STATUS_META[n.status].badgeClass}`}
                  >
                    {NOTIFICATION_STATUS_META[n.status].labelAr}
                  </span>
                  <span className="rounded bg-stone-100 px-2 py-0.5 text-[10.5px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                    {n.channel}
                  </span>
                </div>
                <span className="text-[11px] text-stone-500">
                  {formatRiyadhDateTime(n.simulatedSentAt ?? n.createdAt)}
                </span>
              </div>

              <div className="mt-1 text-[11px] text-stone-500">المستلم: {n.recipientAr}</div>
              <p className={`mt-2 rounded-xl border p-3 leading-relaxed ${softBox}`}>
                {n.messageBodyAr}
              </p>

              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyNotif(n.id, n.messageBodyAr)}
                  className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-1.5 text-[11px] font-bold dark:border-stone-700"
                >
                  {copiedNotifId === n.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      <span>تم نسخ النص</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>نسخ نص الرسالة</span>
                    </>
                  )}
                </button>
                {perms.canSimulateNotification && n.status !== "SIMULATED_SENT" && (
                  <button
                    type="button"
                    data-testid={`simulate-send-btn-${n.id}`}
                    disabled={busy}
                    onClick={() => void onSimulateNotification({ notificationId: n.id })}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#0a553d]"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>محاكاة الإرسال الآن</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // TAB 8: IMMUTABLE APPEND-ONLY AUDIT TRAIL
  // =========================================================================
  return (
    <div className="space-y-4" data-testid="tab-panel-audit">
      <div className={`flex flex-wrap items-center gap-2.5 rounded-2xl border p-3.5 ${cardCls}`}>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={auditQuery}
            onChange={(e) => setAuditQuery(e.target.value)}
            data-testid="audit-search-input"
            placeholder="بحث في سجل العمليات (الموظف، رقم الدفعة، رقم الباب)..."
            className={`w-full rounded-xl border py-2 pl-3 pr-9 text-xs outline-none focus:border-[#0E6B4E] ${inputCls}`}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(AUDIT_CATEGORY_LABELS) as Array<AuditCategory | "ALL">).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setAuditCategory(cat)}
              className={`rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                auditCategory === cat
                  ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                  : inputCls
              }`}
            >
              {AUDIT_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        {filteredAudit.map((ev) => (
          <div
            key={ev.eventId}
            data-testid={`audit-event-${ev.eventId}`}
            className={`rounded-2xl border p-4 text-xs shadow-sm ${cardCls}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <History className="h-4 w-4 text-[#B87A3D]" />
                <span className="font-black">{ev.titleAr}</span>
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                  {AUDIT_CATEGORY_LABELS[ev.category]}
                </span>
                {ev.entityRef && (
                  <span dir="ltr" className="font-mono text-[10.5px] font-bold text-[#0E6B4E]">
                    {ev.entityRef}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-stone-500">
                {formatRiyadhDateTime(ev.occurredAt)}
              </span>
            </div>

            <p className="mt-1.5 leading-relaxed text-stone-600 dark:text-stone-300">
              {ev.descriptionAr}
            </p>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500">
              <span>
                بواسطة: <strong>{ev.actorName}</strong> ({ev.actorRoleAr})
              </span>
              {(ev.beforeValueAr || ev.afterValueAr) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {ev.beforeValueAr && (
                    <span className="rounded bg-rose-50 px-2 py-0.5 font-semibold text-rose-800">
                      قبل: {ev.beforeValueAr}
                    </span>
                  )}
                  {ev.afterValueAr && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900">
                      بعد: {ev.afterValueAr}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
