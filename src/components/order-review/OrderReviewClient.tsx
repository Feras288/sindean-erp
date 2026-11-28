"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  FlaskConical,
  Image as ImageIcon,
  Info,
  Landmark,
  Loader2,
  Paperclip,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { MiniDoorThumbnail } from "@/components/configurator/MiniDoorThumbnail";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanPageHeader, SindeanStatusBadge, SindeanToast } from "@/components/ui";
import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LOCK_OPTIONS,
  CPQ_MODELS,
  formatSarFromHalala,
  getEffectiveLeafType,
} from "@/domain/cpq/config";
import type { CpqCustomer, CpqRoleContext } from "@/domain/cpq/types";
import {
  CASH_WITH_REP_MANDATORY_NOTICE,
  computeOrderReviewSpecsFingerprint,
  ESTIMATED_PRICING_NOTICE,
  evaluateOrderReview,
  formatRiyadhTimestamp,
  LOCAL_RECEIPT_STATUS_LABEL,
  parseOrderReviewImportedJson,
  PAYMENT_METHOD_META,
  validateLocalReceiptFile,
} from "@/domain/order-review/engine";
import {
  getOrderReviewScenario,
  ORDER_REVIEW_SCENARIOS,
} from "@/domain/order-review/scenarios";
import type {
  OrderReviewBootstrapPayload,
  OrderReviewDraft,
  OrderReviewScenarioId,
  ReviewAttachmentItem,
  ReviewDeclarations,
  ReviewPaymentMethod,
  SubmittedOrderContract,
} from "@/domain/order-review/types";
import { SubmissionSuccessView } from "./SubmissionSuccessView";

interface OrderReviewClientProps {
  bootstrap: OrderReviewBootstrapPayload;
  initialRole: CpqRoleContext;
  initialDemoMode: boolean;
  initialScenario?: string;
  initialOrderId?: string | null;
}

function makeAttemptKey(draftId: string): string {
  return `SUB-${draftId}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function OrderReviewClient({
  bootstrap,
  initialRole,
  initialDemoMode,
  initialScenario,
  initialOrderId = null,
}: OrderReviewClientProps) {
  void initialOrderId;
  const router = useRouter();

  const startingScenario = useMemo(() => {
    if (!initialScenario) return null;
    const match = ORDER_REVIEW_SCENARIOS.find((s) => s.id === initialScenario);
    return match ?? null;
  }, [initialScenario]);

  const [draft, setDraft] = useState<OrderReviewDraft>(() =>
    startingScenario
      ? startingScenario.buildDraft(initialRole)
      : bootstrap.initialDraft
  );
  const [submittedOrder, setSubmittedOrder] =
    useState<SubmittedOrderContract | null>(() =>
      startingScenario ? null : bootstrap.alreadySubmittedOrder
    );
  const [attemptKey, setAttemptKey] = useState<string>(() =>
    makeAttemptKey(
      startingScenario ? startingScenario.id : bootstrap.initialDraft.draftId
    )
  );
  const [simulateFailure, setSimulateFailure] = useState<boolean>(() =>
    Boolean(startingScenario?.simulateFailureOnSubmit)
  );
  const [activeScenarioId, setActiveScenarioId] = useState<
    OrderReviewScenarioId | null
  >(() =>
    startingScenario
      ? startingScenario.id
      : bootstrap.initialDraft.isReferenceScenario
        ? "ready_reference"
        : null
  );

  // Declarations — ALWAYS unchecked by default, auto-invalidated if specsFingerprint changes!
  const [declarations, setDeclarations] = useState<ReviewDeclarations>(() => ({
    reviewedDimensionsWithCustomer: false,
    reviewedColorsAndModels: false,
    acknowledgedActiveWarnings: false,
    specsFingerprint: computeOrderReviewSpecsFingerprint(
      startingScenario
        ? startingScenario.buildDraft(initialRole)
        : bootstrap.initialDraft
    ),
  }));

  // Local-only live object/data URLs for receipts & attachments (NEVER stored in localStorage!)
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [attachmentPreviewUrls, setAttachmentPreviewUrls] = useState<
    Record<string, string>
  >({});

  // UI state (synced globally across SINDEAN screens)
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [showDemoBar, setShowDemoBar] = useState<boolean>(initialDemoMode);
  const [expandedLines, setExpandedLines] = useState<Record<string, boolean>>({});
  const [dirtyLocalChanges, setDirtyLocalChanges] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitErrorBanner, setSubmitErrorBanner] = useState<string | null>(null);

  // Modals
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>("");
  const [importError, setImportError] = useState<string | null>(null);
  const [showCustomerEditModal, setShowCustomerEditModal] = useState<boolean>(false);
  const [leaveWarningHref, setLeaveWarningHref] = useState<string | null>(null);
  const [lightboxItem, setLightboxItem] = useState<{
    title: string;
    url: string;
    note?: string;
  } | null>(null);
  const [lightboxZoomed, setLightboxZoomed] = useState<boolean>(false);

  // Local customer quick-edit fields
  const [custForm, setCustForm] = useState<CpqCustomer>(() => ({
    id: draft.customer?.id ?? `cust-${Date.now()}`,
    name: draft.customer?.name ?? "",
    mobile: draft.customer?.mobile ?? "",
    city: draft.customer?.city ?? "",
    address: draft.customer?.address ?? "",
  }));

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const attachAddInputRef = useRef<HTMLInputElement | null>(null);
  const reattachTargetIdRef = useRef<string | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setToast({ type, text });
  };

  // Global Escape key handler to close any open modal cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (lightboxItem) {
        setLightboxItem(null);
        setLightboxZoomed(false);
      } else if (showConfirmModal && !submitting) {
        setShowConfirmModal(false);
      } else if (showImportModal) {
        setShowImportModal(false);
      } else if (showCustomerEditModal) {
        setShowCustomerEditModal(false);
      } else if (leaveWarningHref) {
        setLeaveWarningHref(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    lightboxItem,
    showConfirmModal,
    submitting,
    showImportModal,
    showCustomerEditModal,
    leaveWarningHref,
  ]);

  // Single-source-of-truth evaluation
  const evaluation = useMemo(
    () => evaluateOrderReview(draft, declarations),
    [draft, declarations]
  );

  // Auto-sync declarations reset if specs changed since user checked them
  const specsChangedSinceDeclaration =
    declarations.specsFingerprint !== evaluation.specsFingerprint;
  const dimsChecked =
    !specsChangedSinceDeclaration && declarations.reviewedDimensionsWithCustomer;
  const colorsChecked =
    !specsChangedSinceDeclaration && declarations.reviewedColorsAndModels;
  const warningsChecked =
    !specsChangedSinceDeclaration && declarations.acknowledgedActiveWarnings;

  const updateDeclaration = (
    patch: Partial<Omit<ReviewDeclarations, "specsFingerprint">>
  ) => {
    setDeclarations((prev) => ({
      reviewedDimensionsWithCustomer: specsChangedSinceDeclaration
        ? false
        : prev.reviewedDimensionsWithCustomer,
      reviewedColorsAndModels: specsChangedSinceDeclaration
        ? false
        : prev.reviewedColorsAndModels,
      acknowledgedActiveWarnings: specsChangedSinceDeclaration
        ? false
        : prev.acknowledgedActiveWarnings,
      ...patch,
      specsFingerprint: evaluation.specsFingerprint,
    }));
  };

  const loadScenario = (scenarioId: OrderReviewScenarioId) => {
    const def = getOrderReviewScenario(scenarioId);
    const nextDraft = def.buildDraft(initialRole);
    setDraft(nextDraft);
    setSubmittedOrder(null);
    setAttemptKey(makeAttemptKey(nextDraft.draftId));
    setSimulateFailure(Boolean(def.simulateFailureOnSubmit));
    setActiveScenarioId(scenarioId);
    setReceiptPreviewUrl(null);
    setAttachmentPreviewUrls({});
    setSubmitErrorBanner(null);
    setDirtyLocalChanges(false);
    setDeclarations({
      reviewedDimensionsWithCustomer: false,
      reviewedColorsAndModels: false,
      acknowledgedActiveWarnings: false,
      specsFingerprint: computeOrderReviewSpecsFingerprint(nextDraft),
    });
    notify("success", `تم تحميل ${def.badgeAr}: ${def.titleAr}`);
  };

  const scrollToSection = (anchor: string) => {
    const el = document.getElementById(`review-sec-${anchor}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleNavigateBack = (href: string) => {
    if (dirtyLocalChanges) {
      setLeaveWarningHref(href);
      return;
    }
    router.push(href);
  };

  const downloadJsonFile = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCurrentDraftJson = () => {
    downloadJsonFile(`sindean-draft-${draft.draftId}.json`, {
      ...draft,
      lines: draft.lines.map((l) => ({
        ...l,
        pricingSnapshot: evaluation.lineEvaluations[l.lineId]
          ? {
              unitTotalHalala:
                evaluation.lineEvaluations[l.lineId]!.pricing.unitTotalHalala,
              lineTotalHalala:
                evaluation.lineEvaluations[l.lineId]!.pricing.lineTotalHalala,
            }
          : undefined,
      })),
    });
    notify("success", `تم تصدير المسودة ${draft.draftId} بصيغة JSON بنجاح.`);
  };

  const handleImportJsonConfirm = () => {
    const res = parseOrderReviewImportedJson(importJsonText);
    if (!res.ok) {
      setImportError(res.errorAr);
      return;
    }
    setDraft(res.draft);
    setSubmittedOrder(null);
    setAttemptKey(makeAttemptKey(res.draft.draftId));
    setActiveScenarioId(null);
    setSimulateFailure(false);
    setReceiptPreviewUrl(null);
    setAttachmentPreviewUrls({});
    setSubmitErrorBanner(null);
    setImportError(null);
    setImportJsonText("");
    setShowImportModal(false);
    setDeclarations({
      reviewedDimensionsWithCustomer: false,
      reviewedColorsAndModels: false,
      acknowledgedActiveWarnings: false,
      specsFingerprint: computeOrderReviewSpecsFingerprint(res.draft),
    });
    notify(
      "success",
      `تم استيراد المسودة ${res.draft.draftId} بنجاح وإعادة بناء التحقق والإجماليات.`
    );
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportJsonText(String(reader.result ?? ""));
      setImportError(null);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleReceiptUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const valid = validateLocalReceiptFile(file);
    if (!valid.ok) {
      notify("error", valid.errorAr);
      return;
    }

    const url = URL.createObjectURL(file);
    setReceiptPreviewUrl(url);
    setDraft((prev) => ({
      ...prev,
      payment: {
        ...prev.payment,
        receipt: {
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          uploadedAt: new Date().toISOString(),
          persistedLocallyOnly: true,
          hasLiveFile: true,
        },
      },
      updatedAt: new Date().toISOString(),
    }));
    setDirtyLocalChanges(true);
    notify("success", `تم إرفاق الإيصال ${file.name} محلياً للمعاينة.`);
  };

  const handleAddLocalAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const valid = validateLocalReceiptFile(file);
    if (!valid.ok) {
      notify("error", valid.errorAr);
      return;
    }

    const id = `att-loc-${Date.now()}`;
    const url = URL.createObjectURL(file);
    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

    setAttachmentPreviewUrls((prev) => ({ ...prev, [id]: url }));
    const newAtt: ReviewAttachmentItem = {
      id,
      lineId: draft.lines[0]?.lineId,
      fileName: file.name,
      mimeType: file.type || (isPdf ? "application/pdf" : "image/jpeg"),
      sizeBytes: file.size,
      note: isPdf ? "مخطط / مستند PDF مرفق محلياً" : "صورة ميدانية مرفقة محلياً",
      annotations: [],
      persistedLocallyOnly: true,
      addedAt: new Date().toISOString(),
      kind: isPdf ? "pdf" : "field_photo",
      hasLivePreview: true,
      reattachRequired: false,
    };

    setDraft((prev) => ({
      ...prev,
      attachments: [...prev.attachments, newAtt],
      updatedAt: new Date().toISOString(),
    }));
    setDirtyLocalChanges(true);
    notify("success", `تمت إضافة المرفق ${file.name} محلياً.`);
  };

  const handleReattachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = reattachTargetIdRef.current;
    e.target.value = "";
    if (!file || !targetId) return;

    const valid = validateLocalReceiptFile(file);
    if (!valid.ok) {
      notify("error", valid.errorAr);
      return;
    }

    const url = URL.createObjectURL(file);
    setAttachmentPreviewUrls((prev) => ({ ...prev, [targetId]: url }));
    setDraft((prev) => ({
      ...prev,
      attachments: prev.attachments.map((att) =>
        att.id === targetId
          ? {
              ...att,
              fileName: file.name,
              mimeType: file.type || att.mimeType,
              sizeBytes: file.size,
              hasLivePreview: true,
              reattachRequired: false,
            }
          : att
      ),
      updatedAt: new Date().toISOString(),
    }));
    setDirtyLocalChanges(true);
    notify("success", `تمت إعادة إرفاق الملف ${file.name} للمعاينة المحلية.`);
  };

  const handleConfirmSubmission = async () => {
    if (submitting || !evaluation.canSubmit) return;
    setSubmitting(true);
    setSubmitErrorBanner(null);

    try {
      const res = await fetch("/api/order-review/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draft,
          declarations: {
            reviewedDimensionsWithCustomer: dimsChecked,
            reviewedColorsAndModels: colorsChecked,
            acknowledgedActiveWarnings:
              evaluation.activeWarnings.length === 0 ? true : warningsChecked,
            specsFingerprint: evaluation.specsFingerprint,
          },
          idempotencyKey: attemptKey,
          actorName: draft.salesRepName ?? draft.distributorName ?? "منسق طلبات سنديان",
          simulateFailure,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setShowConfirmModal(false);
        setSubmitErrorBanner(
          data.error ?? "تعذر إرسال الطلب حالياً. لم تُفقد بياناتك ويمكنك إعادة المحاولة."
        );
        notify("error", data.error ?? "فشل إرسال الطلب — يمكنك إعادة المحاولة.");
        return;
      }

      setShowConfirmModal(false);
      setDirtyLocalChanges(false);
      setSubmittedOrder(data.submittedOrder as SubmittedOrderContract);
      notify("success", data.messageAr ?? "تم إرسال الطلب للمراجعة بنجاح.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setShowConfirmModal(false);
      setSubmitErrorBanner(
        "تعذر الاتصال بالخادم أثناء الإرسال. جميع بيانات طلبك محفوظة ولم تتغير حالته — يمكنك إعادة المحاولة."
      );
      notify("error", "فشل الاتصال أثناء إرسال الطلب.");
    } finally {
      setSubmitting(false);
    }
  };

  const configuratorBaseHref = draft.isDatabaseDraft
    ? `/configurator?draft=${encodeURIComponent(draft.draftId)}&role=${draft.roleContext}`
    : `/configurator?role=${draft.roleContext}`;

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBoxCls = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EFE9DF] bg-[#FAF8F5]";

  return (
    <SindeanAppShell
      activeNavId="order-review"
      rootTestId="order-review-shell"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      themeToggleTestId="review-theme-toggle"
      breadcrumbs={[
        { label: "الطلبات", href: "/orders" },
        { label: "تصميم الأبواب", href: configuratorBaseHref },
        { label: "مراجعة الطلب وإرساله" },
      ]}
      headerBadge={
        <span
          dir="ltr"
          className="rounded-lg border border-[#D19A5E]/40 bg-[#B87A3D]/12 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-[#99612B] dark:text-[#F2C78C]"
        >
          {draft.draftId}
        </span>
      }
      roleSwitcher={{
        value: draft.roleContext,
        ariaLabel: "تبديل الدور الوظيفي",
        onChange: (next) =>
          setDraft((prev) => ({
            ...prev,
            roleContext: next as CpqRoleContext,
          })),
        options: [
          {
            value: "coordinator",
            labelAr: "منسق الطلبات",
            shortLabelAr: "منسق الطلبات",
          },
          {
            value: "sales_rep",
            labelAr: "مندوب المبيعات",
            shortLabelAr: "مندوب المبيعات",
          },
          {
            value: "distributor",
            labelAr: "الموزع المعتمد",
            shortLabelAr: "الموزع المعتمد",
          },
        ],
      }}
      mainClassName="pb-28 lg:pb-12"
      afterMainSlot={
        <SindeanToast
          message={toast?.text}
          tone={toast?.type === "error" ? "error" : "success"}
          testId="review-toast"
          onClose={() => setToast(null)}
        />
      }
    >
      {/* Hidden File Inputs */}
      <input
        ref={receiptInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
        className="hidden"
        onChange={handleReceiptUpload}
      />
      <input
        ref={attachAddInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
        className="hidden"
        onChange={handleAddLocalAttachment}
      />
      <input
        ref={reattachInputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
        className="hidden"
        onChange={handleReattachFile}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
        {/* UNIFIED PAGE HEADER + 4-STEP PROGRESS STEPPER */}
        <SindeanPageHeader
          title="مراجعة الطلب وإرساله"
          badges={
            <>
              <SindeanStatusBadge tone="bronze" mono>
                {draft.draftId}
              </SindeanStatusBadge>
              {draft.isReferenceScenario && (
                <SindeanStatusBadge tone="warning">
                  سيناريو مرجعي (ORD-2026-0042)
                </SindeanStatusBadge>
              )}
            </>
          }
          description={`${draft.customer?.name ?? "بدون عميل محدد"} · ${
            dirtyLocalChanges
              ? "تعديلات محلية غير مصدّرة"
              : draft.isDatabaseDraft
                ? "مسودة محفوظة في قاعدة البيانات"
                : "مسودة جاهزة للمراجعة المحلية"
          }`}
          actions={
            <>
              <button
                type="button"
                onClick={() => handleNavigateBack(`${configuratorBaseHref}&step=2`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
              >
                <ArrowRight className="h-3.5 w-3.5" />
                <span>العودة لتعديل الطلب</span>
              </button>

              <button
                type="button"
                data-testid="open-import-draft-btn"
                onClick={() => {
                  setImportError(null);
                  setShowImportModal(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#B87A3D]/45 bg-[#B87A3D]/10 px-3 text-xs font-bold text-[#8F5924] transition hover:bg-[#B87A3D]/20 dark:text-[#F2C78C] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>استيراد مسودة</span>
              </button>

              <button
                type="button"
                onClick={() => setShowDemoBar((v) => !v)}
                data-testid="toggle-scenarios-bar-btn"
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition cursor-pointer ${
                  showDemoBar
                    ? "border-[#0E6B4E] bg-[#0E6B4E]/12 text-[#0E6B4E] dark:text-emerald-300"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-200"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">سيناريوهات (8)</span>
              </button>
            </>
          }
          footer={
            <nav
              aria-label="خطوات إعداد الطلب"
              className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs"
            >
              {[
                { num: 1, label: "العميل", href: `${configuratorBaseHref}&step=1` },
                { num: 2, label: "الأبواب", href: `${configuratorBaseHref}&step=2` },
                {
                  num: 3,
                  label: "المرفقات والدفعة",
                  href: `${configuratorBaseHref}&step=3`,
                },
                { num: 4, label: "المراجعة والإرسال", href: null },
              ].map((st, idx) => {
                const isCurrent = st.num === 4;
                return (
                  <React.Fragment key={st.num}>
                    {isCurrent ? (
                      <span
                        aria-current="step"
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1 font-extrabold text-white shadow-xs"
                      >
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 font-mono text-[10px]">
                          4
                        </span>
                        <span>{st.label}</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleNavigateBack(st.href!)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#FAF8F5] px-2.5 py-1 font-semibold text-[#5C534B] ring-1 ring-[#E3D9CB] transition hover:bg-[#F2EDE6] hover:text-[#171412] dark:bg-[#221E1B] dark:text-stone-200 dark:ring-[#352E28] dark:hover:bg-[#2B2520] cursor-pointer"
                      >
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0E6B4E]/15 font-mono text-[10px] text-[#0E6B4E] dark:bg-emerald-500/20 dark:text-emerald-300">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                        <span>{st.label}</span>
                      </button>
                    )}
                    {idx < 3 && (
                      <span className="shrink-0 text-[#B8ADA0] dark:text-stone-600" aria-hidden="true">
                        ←
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </nav>
          }
        />
        {/* Live Draft Recovery Banner: if user navigated directly to /order-review while having an active unsubmitted draft from Screen 03 */}
        {draft.isReferenceScenario &&
          !submittedOrder &&
          bootstrap.recentDrafts.some((rd) => rd.status !== "SUBMITTED") && (
            <div
              data-testid="active-draft-switch-banner"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-xs ${
                darkMode
                  ? "border-emerald-700/70 bg-emerald-950/50 text-emerald-100"
                  : "border-emerald-300 bg-emerald-50 text-emerald-950"
              }`}
            >
              <div className="space-y-0.5">
                <div className="font-extrabold">
                  أنت تستعرض حالياً نموذجاً تجريبياً مرجعياً (ORD-2026-0042) — ولديك مسودة طلب
                  فعلية جاهزة من معالج التكوين:
                </div>
                <div className="text-[11px] opacity-90">
                  المسودة{" "}
                  <span dir="ltr" className="font-mono font-bold">
                    {bootstrap.recentDrafts[0]!.draftCode}
                  </span>{" "}
                  · العميل: <strong>{bootstrap.recentDrafts[0]!.customerName}</strong> (
                  {bootstrap.recentDrafts[0]!.totalDoors} باب)
                </div>
              </div>
              <Link
                href={`/order-review?draft=${encodeURIComponent(bootstrap.recentDrafts[0]!.draftCode)}&role=${initialRole}`}
                data-testid="load-latest-live-draft-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-[#0a553d]"
              >
                <FileCheck2 className="h-4 w-4" />
                <span>فتح مسودتي الفعلية للمراجعة والإرسال</span>
              </Link>
            </div>
          )}

        {/* 8 Mandatory Demo Scenarios Switcher Bar (Non-intrusive toggleable bar) */}
        {showDemoBar && (
          <section
            data-testid="review-scenarios-bar"
            className={`rounded-2xl border p-4 text-xs ${
              darkMode
                ? "border-[#B87A3D]/40 bg-[#1C1917] text-stone-200"
                : "border-[#B87A3D]/40 bg-[#FBF7F0] text-[#171412]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold text-[#99612B] dark:text-[#D19A5E]">
                لوحة تجربة السيناريوهات الثمانية (تستخدم محرك التحقق والتسعير الحقيقي نفسه):
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {bootstrap.recentDrafts.length > 0 && (
                  <select
                    aria-label="تحميل مسودة من قاعدة البيانات"
                    defaultValue=""
                    onChange={(e) => {
                      if (e.target.value) {
                        router.push(
                          `/order-review?draft=${encodeURIComponent(e.target.value)}&role=${initialRole}`
                        );
                      }
                    }}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                      darkMode
                        ? "border-stone-700 bg-stone-900 text-stone-100"
                        : "border-stone-300 bg-white text-[#171412]"
                    }`}
                  >
                    <option value="">مسودات معالج 03 المحفوظة ({bootstrap.recentDrafts.length})</option>
                    {bootstrap.recentDrafts.map((rd) => (
                      <option key={rd.draftCode} value={rd.draftCode}>
                        {rd.draftCode} — {rd.customerName} ({rd.totalDoors} باب)
                      </option>
                    ))}
                  </select>
                )}

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-rose-300/70 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-900">
                  <input
                    type="checkbox"
                    checked={simulateFailure}
                    onChange={(e) => setSimulateFailure(e.target.checked)}
                    className="accent-rose-700"
                  />
                  <span>تفعيل محاكاة فشل الإرسال</span>
                </label>
              </div>
            </div>

            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {ORDER_REVIEW_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`scenario-btn-${sc.id}`}
                  onClick={() => loadScenario(sc.id)}
                  className={`rounded-xl border p-2.5 text-right transition ${
                    activeScenarioId === sc.id
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/10 ring-1 ring-[#0E6B4E]"
                      : darkMode
                        ? "border-stone-800 bg-stone-900/80 hover:border-[#B87A3D]"
                        : "border-[#E5DDD0] bg-white hover:border-[#B87A3D]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-extrabold">{sc.titleAr}</span>
                    <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] font-bold text-[#99612B] dark:bg-white/10 dark:text-[#D19A5E]">
                      {sc.badgeAr}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[10.5px] text-stone-500">
                    {sc.descriptionAr}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Submission Failure Recovery Banner (Scenario 7 — zero data loss!) */}
        {submitErrorBanner && !submittedOrder && (
          <div
            role="alert"
            data-testid="submit-failure-banner"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
              <div>
                <div className="font-extrabold">تعذر إتمام إرسال الطلب للمراجعة</div>
                <p className="mt-0.5">{submitErrorBanner}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {simulateFailure && (
                <button
                  type="button"
                  onClick={() => {
                    setSimulateFailure(false);
                    setSubmitErrorBanner(null);
                    setShowConfirmModal(true);
                  }}
                  data-testid="retry-after-failure-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 font-extrabold text-white hover:bg-[#0a553d]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تعطيل المحاكاة وإعادة المحاولة</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowConfirmModal(true)}
                className="rounded-xl border border-rose-400 bg-white px-3.5 py-2 font-bold text-rose-900 hover:bg-rose-100"
              >
                إعادة المحاولة
              </button>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* EITHER: SUBMISSION SUCCESS EXPERIENCE OR FULL REVIEW WORKSPACE    */}
        {/* ================================================================ */}
        {submittedOrder ? (
          <SubmissionSuccessView
            submittedOrder={submittedOrder}
            publicTrackingBaseUrl={bootstrap.publicTrackingBaseUrl}
            darkMode={darkMode}
            onExportJson={() => {
              downloadJsonFile(
                `sindean-order-${submittedOrder.orderId}.json`,
                submittedOrder
              );
              notify(
                "success",
                `تم تصدير عقد بيانات الطلب المرسل ${submittedOrder.orderId} بصيغة JSON.`
              );
            }}
            onStartNewReview={() => loadScenario("ready_reference")}
            onNotify={notify}
          />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            {/* ============================================================ */}
            {/* MAIN WIDE REVIEW COLUMN (8 cols on lg+)                      */}
            {/* ============================================================ */}
            <div className="space-y-5 lg:col-span-8">
              {/* 1. CUSTOMER & ORDER INFORMATION CARD */}
              <section
                id="review-sec-customer"
                data-testid="customer-summary-card"
                className={`rounded-2xl border p-5 shadow-xs ${cardCls}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 dark:border-stone-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B87A3D]/15 text-[#99612B]">
                      <User className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-black">بيانات الطلب</h2>
                      <p className="text-[11px] text-stone-500">
                        بيانات العميل والجهة المرسِلة ومعرف المسودة
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustForm({
                          id: draft.customer?.id ?? `cust-loc-${Date.now()}`,
                          name: draft.customer?.name ?? "",
                          mobile: draft.customer?.mobile ?? "",
                          city: draft.customer?.city ?? "",
                          address: draft.customer?.address ?? "",
                        });
                        setShowCustomerEditModal(true);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                        darkMode
                          ? "border-stone-700 bg-stone-900 hover:bg-stone-800"
                          : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                      }`}
                    >
                      <Edit3 className="h-3.5 w-3.5 text-[#B87A3D]" />
                      <span>تعديل بيانات العميل</span>
                    </button>
                    {draft.isDatabaseDraft && (
                      <button
                        type="button"
                        onClick={() =>
                          handleNavigateBack(`${configuratorBaseHref}&step=1`)
                        }
                        className="text-xs font-bold text-[#0E6B4E] hover:underline"
                      >
                        تعديل في الشاشة 03
                      </button>
                    )}
                  </div>
                </div>

                {!draft.customer ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" />
                      <span className="font-bold">
                        لم يتم تحديد بيانات العميل بعد — هذا الحقل إلزامي قبل الإرسال.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCustForm({
                          id: `cust-loc-${Date.now()}`,
                          name: "",
                          mobile: "",
                          city: "",
                          address: "",
                        });
                        setShowCustomerEditModal(true);
                      }}
                      className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
                    >
                      إدخال بيانات العميل الآن
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                      <div className="text-[11px] text-stone-500">اسم العميل</div>
                      <div className="mt-1 font-extrabold">
                        {draft.customer.name || (
                          <span className="text-rose-600">بيان ناقص</span>
                        )}
                      </div>
                    </div>
                    <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                      <div className="text-[11px] text-stone-500">رقم الجوال</div>
                      <div dir="ltr" className="mt-1 text-right font-mono font-bold">
                        {draft.customer.mobile || (
                          <span className="font-sans text-rose-600">بيان ناقص</span>
                        )}
                      </div>
                    </div>
                    <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                      <div className="text-[11px] text-stone-500">المدينة</div>
                      <div className="mt-1 font-bold">
                        {draft.customer.city || (
                          <span className="text-rose-600">بيان ناقص</span>
                        )}
                      </div>
                    </div>
                    <div className={`rounded-xl border p-3 sm:col-span-2 ${softBoxCls}`}>
                      <div className="text-[11px] text-stone-500">العنوان</div>
                      <div className="mt-1 font-semibold">
                        {draft.customer.address || (
                          <span className="text-rose-600">بيان ناقص</span>
                        )}
                      </div>
                    </div>
                    <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                      <div className="text-[11px] text-stone-500">معرف المسودة وآخر تحديث</div>
                      <div dir="ltr" className="mt-1 text-right font-mono font-bold">
                        {draft.draftId}
                      </div>
                      <div className="mt-0.5 text-[10px] text-stone-500">
                        {formatRiyadhTimestamp(draft.updatedAt)}
                      </div>
                    </div>
                    {draft.distributorName && (
                      <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                        <div className="text-[11px] text-stone-500">الموزع</div>
                        <div className="mt-1 flex items-center gap-1.5 font-bold">
                          <Building2 className="h-3.5 w-3.5 text-[#B87A3D]" />
                          <span>{draft.distributorName}</span>
                        </div>
                      </div>
                    )}
                    {draft.salesRepName && (
                      <div className={`rounded-xl border p-3 ${softBoxCls}`}>
                        <div className="text-[11px] text-stone-500">المندوب المسؤول</div>
                        <div className="mt-1 font-bold">{draft.salesRepName}</div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 2. VISUAL ORDER ITEMS (DOORS REVIEW CARDS) */}
              <section
                id="review-sec-lines"
                data-testid="visual-order-items-section"
                className={`rounded-2xl border p-5 shadow-xs ${cardCls}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 dark:border-stone-800">
                  <div>
                    <h2 className="text-base font-black">
                      ملخص بنود الأبواب ({evaluation.draftEval.totalLines} بنود ·{" "}
                      <span className="font-mono">{evaluation.draftEval.totalUnits}</span>{" "}
                      باباً)
                    </h2>
                    <p className="text-[11px] text-stone-500">
                      تُعاد مراجعة جميع المقاسات والتوافقات والأسعار حياً من التكوين الهندسي
                      لكل باب
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportCurrentDraftJson}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      darkMode
                        ? "border-stone-700 bg-stone-900 hover:bg-stone-800"
                        : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                    }`}
                  >
                    <Download className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>تصدير المسودة JSON</span>
                  </button>
                </div>

                {/* Needs Repricing Alert (if imported pricingSnapshot contradicted CPQ rules) */}
                {evaluation.needsRepricing && evaluation.repricingReasonAr && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-xs text-rose-950">
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                      <div>
                        <div className="font-extrabold">حالة التسعير: يحتاج إعادة تسعير</div>
                        <p className="mt-0.5">{evaluation.repricingReasonAr}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({
                          ...prev,
                          linePricingSnapshots: undefined,
                          updatedAt: new Date().toISOString(),
                        }));
                        notify(
                          "success",
                          "تمت إعادة احتساب الأسعار وفق قواعد تسعير مهيّئ سنديان المعتمدة."
                        );
                      }}
                      className="rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white hover:bg-rose-800"
                    >
                      إعادة التسعير الآن
                    </button>
                  </div>
                )}

                {draft.lines.length === 0 ? (
                  <div className="mt-4 rounded-2xl border border-dashed border-rose-300 bg-rose-50/70 p-6 text-center text-xs text-rose-950">
                    <AlertCircle className="mx-auto h-7 w-7 text-rose-600" />
                    <p className="mt-2 font-extrabold">
                      لا توجد بنود أبواب في هذا الطلب حتى الآن
                    </p>
                    <p className="mt-1 text-rose-900/80">
                      انتقل إلى معالج تكوين الأبواب لإضافة باب واحد صالح على الأقل أو استورد
                      مسودة JSON جاهزة.
                    </p>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleNavigateBack(`${configuratorBaseHref}&step=2`)
                        }
                        className="rounded-xl bg-[#171412] px-4 py-2 font-extrabold text-white"
                      >
                        الذهاب إلى معالج الأبواب (03)
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3.5">
                    {draft.lines.map((line) => {
                      const lineEval = evaluation.lineEvaluations[line.lineId]!;
                      const cfg = line.configuration;
                      const modelDef = CPQ_MODELS[cfg.model];
                      const colorDef = CPQ_COLORS[cfg.color];
                      const frameDef = CPQ_FRAME_OPTIONS[cfg.frameOption];
                      const archDef = CPQ_ARCHITRAVE_OPTIONS[cfg.architraveOption];
                      const lockDef = CPQ_LOCK_OPTIONS[cfg.lockType];
                      const isDouble = getEffectiveLeafType(cfg) === "double";
                      const expanded = Boolean(expandedLines[line.lineId]);

                      const blockingMsgs = lineEval.messages.filter(
                        (m) => m.severity === "blocking"
                      );
                      const warnMsgs = lineEval.messages.filter(
                        (m) => m.severity === "warning"
                      );

                      return (
                        <article
                          key={line.lineId}
                          data-testid={`review-line-${line.lineId}`}
                          className={`rounded-2xl border p-4 transition ${
                            lineEval.status === "blocking"
                              ? "border-rose-300 bg-rose-50/50 dark:border-rose-900 dark:bg-rose-950/20"
                              : lineEval.status === "warning"
                                ? "border-amber-300 bg-amber-50/35 dark:border-amber-800 dark:bg-amber-950/15"
                                : softBoxCls
                          }`}
                        >
                          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                            {/* Mini SVG Door Preview */}
                            <div
                              className={`flex items-center justify-center rounded-xl border p-2.5 sm:w-24 shrink-0 ${
                                darkMode
                                  ? "border-stone-700 bg-stone-950"
                                  : "border-[#E5DDD0] bg-white"
                              }`}
                            >
                              <MiniDoorThumbnail
                                config={cfg}
                                className="h-20 w-16"
                              />
                            </div>

                            {/* Core Specs & Price */}
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="rounded-md bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-bold text-[#F2C78C]">
                                    {line.lineId}
                                  </span>
                                  <h3 className="text-sm font-black">
                                    {modelDef.nameAr} ({modelDef.code})
                                  </h3>
                                  {isDouble && (
                                    <span className="rounded-full bg-[#B87A3D]/20 px-2 py-0.5 text-[10px] font-bold text-[#99612B]">
                                      ضلفتان
                                    </span>
                                  )}
                                  {lineEval.status === "blocking" ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-extrabold text-white">
                                      <AlertCircle className="h-3 w-3" />
                                      <span>{lineEval.blockingCount} خطأ مانع</span>
                                    </span>
                                  ) : lineEval.status === "warning" ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-950">
                                      <AlertTriangle className="h-3 w-3" />
                                      <span>{lineEval.warningCount} تحذير</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                      <CheckCircle2 className="h-3 w-3" />
                                      <span>صالح للمراجعة</span>
                                    </span>
                                  )}
                                </div>

                                <div className="text-left">
                                  <div
                                    dir="ltr"
                                    className="font-mono text-sm font-black text-[#0E6B4E]"
                                  >
                                    {formatSarFromHalala(lineEval.pricing.lineTotalHalala)}
                                  </div>
                                  <div className="text-[10.5px] text-stone-500">
                                    <span className="font-mono font-bold">
                                      {line.quantity}
                                    </span>{" "}
                                    ×{" "}
                                    <span dir="ltr" className="font-mono">
                                      {formatSarFromHalala(lineEval.pricing.unitTotalHalala)}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Concise 2-Line Specs Summary */}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
                                <span className="inline-flex items-center gap-1.5 font-semibold">
                                  <span
                                    className="inline-block h-3 w-3 rounded-full border border-black/20"
                                    style={{ backgroundColor: colorDef.baseHex }}
                                  />
                                  {colorDef.nameAr}
                                </span>
                                <span>·</span>
                                <span dir="ltr" className="font-mono font-bold">
                                  {cfg.openingWidthMm} × {cfg.openingHeightMm} مم
                                </span>
                                <span>·</span>
                                <span>
                                  {cfg.hingeSide === "right" ? "مفصلات يمين" : "مفصلات يسار"} /{" "}
                                  {cfg.swingDirection === "push" ? "دفع" : "سحب"}
                                </span>
                                <span>·</span>
                                <span>
                                  {frameDef.nameAr} ({archDef.nameAr})
                                </span>
                                <span>·</span>
                                <span>{lockDef.shortAr}</span>
                              </div>

                              {line.locationNote && (
                                <div className="text-[11px] font-semibold text-[#99612B] dark:text-[#D19A5E]">
                                  الموقع: {line.locationNote}
                                </div>
                              )}

                              {/* Inline Blocking Messages */}
                              {blockingMsgs.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  {blockingMsgs.map((bm) => (
                                    <div
                                      key={bm.id}
                                      className="rounded-xl border border-rose-300 bg-rose-100/80 p-2.5 text-[11.5px] text-rose-950"
                                    >
                                      <div className="font-extrabold">{bm.titleAr}</div>
                                      <div className="mt-0.5 text-rose-900/90">
                                        {bm.reasonAr} — {bm.suggestionAr}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Action Bar: Expand All Specs + Edit Door */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                                <button
                                  type="button"
                                  data-testid={`expand-specs-${line.lineId}`}
                                  onClick={() =>
                                    setExpandedLines((prev) => ({
                                      ...prev,
                                      [line.lineId]: !prev[line.lineId],
                                    }))
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#0E6B4E] hover:underline"
                                >
                                  {expanded ? (
                                    <>
                                      <ChevronUp className="h-3.5 w-3.5" />
                                      <span>إخفاء المواصفات التفصيلية</span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="h-3.5 w-3.5" />
                                      <span>عرض جميع المواصفات</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleNavigateBack(
                                      `${configuratorBaseHref}&step=2&line=${encodeURIComponent(line.lineId)}`
                                    )
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold text-[#171412] hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                                >
                                  <Edit3 className="h-3 w-3 text-[#B87A3D]" />
                                  <span>تعديل الباب</span>
                                </button>
                              </div>

                              {/* Expandable Full Engineering Specs Drawer */}
                              {expanded && (
                                <div
                                  data-testid={`specs-drawer-${line.lineId}`}
                                  className={`mt-2 grid gap-2 rounded-xl border p-3 text-[11.5px] sm:grid-cols-2 lg:grid-cols-3 ${
                                    darkMode
                                      ? "border-stone-700 bg-stone-950/70"
                                      : "border-[#E5DDD0] bg-white"
                                  }`}
                                >
                                  <div>
                                    <span className="text-stone-500">مقاس الفتحة: </span>
                                    <strong dir="ltr" className="font-mono">
                                      {cfg.openingWidthMm} × {cfg.openingHeightMm} مم
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">
                                      مقاس الدرفة الصافي المشتق:{" "}
                                    </span>
                                    <strong dir="ltr" className="font-mono">
                                      {lineEval.geometry.netLeafWidthMm} ×{" "}
                                      {lineEval.geometry.netLeafHeightMm} مم
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">سماكة الجدار: </span>
                                    <strong dir="ltr" className="font-mono">
                                      {cfg.wallThicknessMm} مم
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">الحلق: </span>
                                    <strong>{frameDef.nameAr}</strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">البراويز: </span>
                                    <strong>{archDef.nameAr}</strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">القفل: </span>
                                    <strong>{lockDef.nameAr}</strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">الفتح والمفصلات: </span>
                                    <strong>
                                      {cfg.hingeSide === "right" ? "يمين" : "يسار"} —{" "}
                                      {cfg.swingDirection === "push" ? "دفع" : "سحب"}
                                    </strong>
                                  </div>
                                  <div>
                                    <span className="text-stone-500">الكمية: </span>
                                    <strong className="font-mono">{line.quantity} باب</strong>
                                  </div>
                                  {line.notes && (
                                    <div className="sm:col-span-2 lg:col-span-3">
                                      <span className="text-stone-500">ملاحظات البند: </span>
                                      <span>{line.notes}</span>
                                    </div>
                                  )}
                                  {warnMsgs.length > 0 && (
                                    <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-950">
                                      {warnMsgs.map((w) => (
                                        <div key={w.id}>
                                          • <strong>{w.titleAr}:</strong> {w.reasonAr}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 3. REMAINING WARNINGS & BLOCKING ERRORS PANEL */}
              {(evaluation.blockingIssues.length > 0 ||
                evaluation.activeWarnings.length > 0) && (
                <section
                  id="review-sec-warnings"
                  data-testid="warnings-errors-panel"
                  className={`rounded-2xl border p-5 shadow-xs space-y-4 ${cardCls}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-black">
                      التحذيرات والأخطاء المتبقية
                    </h2>
                    <div className="flex items-center gap-2 text-xs">
                      {evaluation.blockingIssues.length > 0 && (
                        <span className="rounded-full bg-rose-100 px-2.5 py-0.5 font-extrabold text-rose-900">
                          {evaluation.blockingIssues.length} خطأ مانع
                        </span>
                      )}
                      {evaluation.activeWarnings.length > 0 && (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-extrabold text-amber-950">
                          {evaluation.activeWarnings.length} تحذير غير مانع
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Blocking Issues (Cannot be overridden!) */}
                  {evaluation.blockingIssues.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-rose-700 dark:text-rose-400">
                        أخطاء مانعة للإرسال (لا يمكن تجاوزها):
                      </div>
                      {evaluation.blockingIssues.map((err) => (
                        <div
                          key={err.id}
                          className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950"
                        >
                          <div>
                            <div className="font-extrabold">{err.titleAr}</div>
                            <p className="mt-0.5 text-[11px]">{err.detailAr}</p>
                            <p className="mt-0.5 text-[11px] font-semibold text-rose-800">
                              الإجراء المقترح: {err.suggestionAr}
                            </p>
                          </div>
                          {err.lineId && (
                            <button
                              type="button"
                              onClick={() =>
                                handleNavigateBack(
                                  `${configuratorBaseHref}&step=2&line=${encodeURIComponent(err.lineId!)}`
                                )
                              }
                              className="shrink-0 rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-800"
                            >
                              تصحيح البند {err.lineId}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Active Non-Blocking Warnings + Mandatory Acknowledgment Checkbox */}
                  {evaluation.activeWarnings.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="text-xs font-extrabold text-amber-800 dark:text-amber-300">
                        تحذيرات غير مانعة (يتطلب الإقرار بالاطلاع عليها قبل الإرسال):
                      </div>
                      {evaluation.activeWarnings.map((w) => (
                        <div
                          key={w.id}
                          className="rounded-xl border border-amber-300 bg-amber-50/80 p-3 text-xs text-amber-950"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-extrabold">{w.titleAr}</span>
                            {w.lineId && (
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                                {w.lineId}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px]">{w.detailAr}</p>
                          <p className="mt-0.5 text-[11px] font-semibold text-amber-900">
                            التوصية: {w.suggestionAr}
                          </p>
                        </div>
                      ))}

                      <label
                        data-testid="warning-ack-label"
                        className="flex cursor-pointer items-start gap-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5 text-xs font-extrabold text-amber-950"
                      >
                        <input
                          type="checkbox"
                          data-testid="warning-ack-checkbox"
                          checked={warningsChecked}
                          onChange={(e) =>
                            updateDeclaration({
                              acknowledgedActiveWarnings: e.target.checked,
                            })
                          }
                          className="mt-0.5 h-4 w-4 shrink-0 accent-amber-700"
                        />
                        <span>
                          اطلعت على التحذيرات الموضحة وأفهم أنها قد تتطلب مراجعة من المصنع.
                        </span>
                      </label>
                    </div>
                  )}
                </section>
              )}

              {/* 4. ADVANCE PAYMENT & LOCAL RECEIPT SECTION */}
              <section
                id="review-sec-payment"
                data-testid="advance-payment-section"
                className={`rounded-2xl border p-5 shadow-xs space-y-4 ${cardCls}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3.5 dark:border-stone-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-[#0E6B4E]">
                      <CreditCard className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-black">الدفعة المقدمة</h2>
                      <p className="text-[11px] text-stone-500">
                        تسجيل الدفعة المقدمة اختياري (يمكن ترك المبلغ 0.00 ر.س) وتخضع جميع
                        الدفعات للتحقق المالي
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-stone-300 px-2.5 py-1 text-[11px] font-bold text-stone-600 dark:border-stone-700 dark:text-stone-300">
                    {evaluation.financials.paymentStatusLabelAr}
                  </span>
                </div>

                {/* Deposit Amount Input */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="review-deposit-amount"
                      className="mb-1.5 block text-xs font-extrabold"
                    >
                      مبلغ الدفعة المقدمة (ر.س)
                    </label>
                    <div className="relative">
                      <input
                        id="review-deposit-amount"
                        data-testid="deposit-amount-input"
                        type="number"
                        inputMode="decimal"
                        dir="ltr"
                        min={0}
                        step="0.01"
                        value={draft.payment.amountSar}
                        onChange={(e) => {
                          const val = e.target.value === "" ? 0 : Number(e.target.value);
                          setDraft((prev) => ({
                            ...prev,
                            payment: {
                              ...prev.payment,
                              amountSar: Number.isFinite(val) ? val : 0,
                            },
                            updatedAt: new Date().toISOString(),
                          }));
                          setDirtyLocalChanges(true);
                        }}
                        className={`w-full rounded-xl border py-2.5 pl-3.5 pr-14 font-mono text-sm font-extrabold focus:border-[#B87A3D] focus:outline-none ${
                          darkMode
                            ? "border-stone-700 bg-stone-900 text-white"
                            : "border-[#D8CEC0] bg-[#FAF8F5] text-[#171412]"
                        }`}
                      />
                      <span className="pointer-events-none absolute right-3.5 top-2.5 text-xs font-bold text-stone-500">
                        SAR
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-stone-500">
                      الحد الأقصى المسموح:{" "}
                      <span dir="ltr" className="font-mono font-bold">
                        {formatSarFromHalala(evaluation.financials.grandTotalHalala)}
                      </span>
                    </p>
                  </div>

                  {/* Quick Deposit Helpers */}
                  <div className="flex flex-col justify-end gap-1.5">
                    <span className="text-[11px] font-bold text-stone-500">
                      اختصارات سريعة لمبلغ الدفعة:
                    </span>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {[
                        { label: "بدون دفعة (0)", ratio: 0 },
                        { label: "50% دفعة مقدمة", ratio: 0.5 },
                        { label: "كامل الإجمالي", ratio: 1 },
                      ].map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            const sar = Number(
                              (
                                (evaluation.financials.grandTotalHalala * opt.ratio) /
                                100
                              ).toFixed(2)
                            );
                            setDraft((prev) => ({
                              ...prev,
                              payment: { ...prev.payment, amountSar: sar },
                            }));
                            setDirtyLocalChanges(true);
                          }}
                          className={`rounded-lg border px-2.5 py-1.5 font-bold transition ${
                            darkMode
                              ? "border-stone-700 bg-stone-900 hover:border-[#B87A3D]"
                              : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {evaluation.financials.depositErrorAr && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" />
                    <span>{evaluation.financials.depositErrorAr}</span>
                  </div>
                )}

                {/* 3 Payment Method Cards */}
                <div className="space-y-2">
                  <div className="text-xs font-extrabold">طريقة الدفع</div>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        {
                          key: "bank_transfer" as ReviewPaymentMethod,
                          icon: Landmark,
                        },
                        {
                          key: "cash_with_rep" as ReviewPaymentMethod,
                          icon: Banknote,
                        },
                        {
                          key: "pos_mada" as ReviewPaymentMethod,
                          icon: CreditCard,
                        },
                      ] as const
                    ).map(({ key, icon: Icon }) => {
                      const selected = draft.payment.method === key;
                      const meta = PAYMENT_METHOD_META[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          data-testid={`payment-method-${key}`}
                          onClick={() => {
                            setDraft((prev) => ({
                              ...prev,
                              payment: { ...prev.payment, method: key },
                            }));
                            setDirtyLocalChanges(true);
                          }}
                          className={`flex flex-col items-start gap-1.5 rounded-2xl border p-3.5 text-right transition ${
                            selected
                              ? "border-[#0E6B4E] bg-[#0E6B4E]/10 ring-2 ring-[#0E6B4E]/30"
                              : darkMode
                                ? "border-stone-800 bg-stone-900/70 hover:border-stone-600"
                                : "border-[#E5DDD0] bg-[#FAF8F5] hover:border-[#B87A3D]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <Icon
                              className={`h-5 w-5 ${
                                selected ? "text-[#0E6B4E]" : "text-[#B87A3D]"
                              }`}
                            />
                            {selected && (
                              <CheckCircle2 className="h-4 w-4 text-[#0E6B4E]" />
                            )}
                          </div>
                          <div className="text-xs font-black">{meta.titleAr}</div>
                          <div className="text-[10.5px] text-stone-500">
                            {meta.shortAr}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Method-Specific Details & Mandatory Disclaimers */}
                {draft.payment.method && (
                  <div className={`space-y-3 rounded-2xl border p-4 text-xs ${softBoxCls}`}>
                    {/* Verification Disclaimer Banner */}
                    <div
                      data-testid="payment-method-notice"
                      className={`flex items-start gap-2 rounded-xl border p-3 ${
                        draft.payment.method === "cash_with_rep"
                          ? "border-amber-400 bg-amber-50 text-amber-950 font-bold"
                          : "border-sky-300 bg-sky-50 text-sky-950"
                      }`}
                    >
                      <Info className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>
                        {draft.payment.method === "cash_with_rep"
                          ? CASH_WITH_REP_MANDATORY_NOTICE
                          : PAYMENT_METHOD_META[draft.payment.method].verificationNoteAr}
                      </span>
                    </div>

                    {/* Bank Transfer or POS Reference + Local Receipt Upload */}
                    {(draft.payment.method === "bank_transfer" ||
                      draft.payment.method === "pos_mada") && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">
                            {draft.payment.method === "bank_transfer"
                              ? "مرجع التحويل البنكي (اختياري)"
                              : "مرجع عملية نقاط البيع (إن وجد)"}
                          </label>
                          <input
                            type="text"
                            dir="ltr"
                            value={draft.payment.referenceCode}
                            onChange={(e) => {
                              setDraft((prev) => ({
                                ...prev,
                                payment: {
                                  ...prev.payment,
                                  referenceCode: e.target.value,
                                },
                              }));
                              setDirtyLocalChanges(true);
                            }}
                            placeholder="TRF-2026-0042"
                            className={`w-full rounded-xl border px-3 py-2 font-mono text-xs ${
                              darkMode
                                ? "border-stone-700 bg-stone-950 text-white"
                                : "border-stone-300 bg-white text-[#171412]"
                            }`}
                          />
                        </div>

                        {/* Local Receipt Upload Widget */}
                        <div>
                          <div className="mb-1 text-[11px] font-bold">
                            إيصال الدفعة (PNG / JPG / PDF — حد أقصى 5 م.ب)
                          </div>
                          {draft.payment.receipt ? (
                            <div
                              data-testid="uploaded-receipt-card"
                              className={`flex items-center justify-between gap-2 rounded-xl border p-2 ${
                                darkMode
                                  ? "border-stone-700 bg-stone-950"
                                  : "border-emerald-300 bg-emerald-50/70"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                {receiptPreviewUrl &&
                                draft.payment.receipt.mimeType.startsWith("image/") ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={receiptPreviewUrl}
                                    alt={draft.payment.receipt.fileName}
                                    className="h-10 w-10 rounded-lg object-cover border border-stone-300"
                                  />
                                ) : (
                                  <FileText className="h-8 w-8 shrink-0 text-[#B87A3D]" />
                                )}
                                <div className="min-w-0">
                                  <div className="truncate text-[11px] font-extrabold">
                                    {draft.payment.receipt.fileName}
                                  </div>
                                  <div className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
                                    {LOCAL_RECEIPT_STATUS_LABEL}
                                  </div>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {receiptPreviewUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (
                                        draft.payment.receipt?.mimeType.startsWith(
                                          "image/"
                                        )
                                      ) {
                                        setLightboxItem({
                                          title: draft.payment.receipt.fileName,
                                          url: receiptPreviewUrl,
                                          note: LOCAL_RECEIPT_STATUS_LABEL,
                                        });
                                      } else {
                                        window.open(receiptPreviewUrl, "_blank");
                                      }
                                    }}
                                    aria-label="معاينة الإيصال"
                                    className="rounded-lg p-1.5 hover:bg-black/10"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => receiptInputRef.current?.click()}
                                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[10px] font-bold text-[#171412]"
                                >
                                  استبدال
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReceiptPreviewUrl(null);
                                    setDraft((prev) => ({
                                      ...prev,
                                      payment: { ...prev.payment, receipt: null },
                                    }));
                                  }}
                                  aria-label="حذف الإيصال"
                                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-100"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => receiptInputRef.current?.click()}
                              className={`flex w-full items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-2 text-xs font-bold transition ${
                                darkMode
                                  ? "border-stone-600 hover:border-[#B87A3D]"
                                  : "border-stone-400 bg-white hover:border-[#B87A3D]"
                              }`}
                            >
                              <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
                              <span>اختيار ملف إيصال من الجهاز (محلياً)</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Cash With Rep Fields (NO confirm-receipt button!) */}
                    {draft.payment.method === "cash_with_rep" && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">
                            اسم المندوب المستلم
                          </label>
                          <input
                            type="text"
                            value={draft.payment.repName}
                            onChange={(e) => {
                              setDraft((prev) => ({
                                ...prev,
                                payment: { ...prev.payment, repName: e.target.value },
                              }));
                              setDirtyLocalChanges(true);
                            }}
                            className={`w-full rounded-xl border px-3 py-2 text-xs ${
                              darkMode
                                ? "border-stone-700 bg-stone-950 text-white"
                                : "border-stone-300 bg-white text-[#171412]"
                            }`}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold">
                            تاريخ التسليم المعلن
                          </label>
                          <input
                            type="date"
                            dir="ltr"
                            value={draft.payment.handoverDate}
                            onChange={(e) => {
                              setDraft((prev) => ({
                                ...prev,
                                payment: {
                                  ...prev.payment,
                                  handoverDate: e.target.value,
                                },
                              }));
                              setDirtyLocalChanges(true);
                            }}
                            className={`w-full rounded-xl border px-3 py-2 font-mono text-xs ${
                              darkMode
                                ? "border-stone-700 bg-stone-950 text-white"
                                : "border-stone-300 bg-white text-[#171412]"
                            }`}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-[11px] font-bold">
                            ملاحظات اختيارية حول التسليم النقدي
                          </label>
                          <input
                            type="text"
                            value={draft.payment.notes}
                            onChange={(e) => {
                              setDraft((prev) => ({
                                ...prev,
                                payment: { ...prev.payment, notes: e.target.value },
                              }));
                              setDirtyLocalChanges(true);
                            }}
                            placeholder="مثال: سُلّم المبلغ نقداً في موقع المشروع..."
                            className={`w-full rounded-xl border px-3 py-2 text-xs ${
                              darkMode
                                ? "border-stone-700 bg-stone-950 text-white"
                                : "border-stone-300 bg-white text-[#171412]"
                            }`}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 5. ATTACHMENTS, PHOTOS & BLUEPRINTS SECTION */}
              <section
                id="review-sec-attachments"
                data-testid="attachments-review-section"
                className={`rounded-2xl border p-5 shadow-xs space-y-4 ${cardCls}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3.5 dark:border-stone-800">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-stone-200/70 text-[#171412] dark:bg-stone-800 dark:text-stone-100">
                      <Paperclip className="h-4 w-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-black">
                        المرفقات ({draft.attachments.length})
                      </h2>
                      <p className="text-[11px] text-stone-500">
                        صور القياس الميداني والمخططات — تُعاين محلياً دون صور وهمية
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => attachAddInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#171412] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-stone-800"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#D19A5E]" />
                    <span>إضافة صورة أو مخطط</span>
                  </button>
                </div>

                {draft.attachments.length === 0 ? (
                  <div className={`rounded-2xl border border-dashed p-6 text-center text-xs ${softBoxCls}`}>
                    <ImageIcon className="mx-auto h-7 w-7 text-[#B87A3D]" />
                    <p className="mt-2 font-bold">لا توجد مرفقات أو مخططات مرتبطة حالياً (اختياري)</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      يمكنك إضافة صور فتحات ميدانية أو مخطط PDF محلياً للمعاينة قبل الإرسال.
                    </p>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {draft.attachments.map((att) => {
                      const liveUrl = attachmentPreviewUrls[att.id];
                      const isImage = att.mimeType.startsWith("image/");
                      const isPdf =
                        att.mimeType === "application/pdf" ||
                        att.fileName.toLowerCase().endsWith(".pdf");

                      return (
                        <div
                          key={att.id}
                          data-testid={`attachment-card-${att.id}`}
                          className={`flex gap-3 rounded-2xl border p-3 text-xs ${softBoxCls}`}
                        >
                          {/* Thumbnail or Honest Missing State (NEVER fake photo!) */}
                          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-stone-300 bg-white dark:border-stone-700 dark:bg-stone-950">
                            {liveUrl && isImage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setLightboxItem({
                                    title: att.fileName,
                                    url: liveUrl,
                                    note: att.note,
                                  })
                                }
                                className="h-full w-full"
                                aria-label={`معاينة ${att.fileName}`}
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={liveUrl}
                                  alt={att.fileName}
                                  className="h-full w-full object-cover"
                                />
                              </button>
                            ) : isPdf ? (
                              <div className="flex flex-col items-center justify-center text-center text-[10px] text-[#99612B]">
                                <FileText className="h-6 w-6" />
                                <span className="mt-0.5 font-mono font-bold">PDF</span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center p-1.5 text-center text-[9.5px] font-bold text-amber-800">
                                <AlertTriangle className="mb-1 h-4 w-4 text-amber-600" />
                                <span>معاينة غير متاحة</span>
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="truncate font-extrabold">{att.fileName}</div>
                              <button
                                type="button"
                                onClick={() => {
                                  setDraft((prev) => ({
                                    ...prev,
                                    attachments: prev.attachments.filter(
                                      (a) => a.id !== att.id
                                    ),
                                  }));
                                  setDirtyLocalChanges(true);
                                }}
                                aria-label={`حذف ${att.fileName}`}
                                className="text-stone-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-stone-500">
                              <span>{isPdf ? "مخطط PDF" : "صورة ميدانية"}</span>
                              {att.lineId && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono font-bold text-[#99612B]">
                                    البند {att.lineId}
                                  </span>
                                </>
                              )}
                              <span>·</span>
                              <span dir="ltr" className="font-mono">
                                {Math.max(1, Math.round(att.sizeBytes / 1024))} KB
                              </span>
                            </div>

                            {att.note && (
                              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                                {att.note}
                              </p>
                            )}

                            {/* Honest local availability status + Reattach or Preview action */}
                            {att.reattachRequired && !liveUrl ? (
                              <div className="space-y-1.5 pt-1">
                                <div className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300">
                                  المعاينة غير متاحة حتى يُعاد اختيار الملف
                                </div>
                                <button
                                  type="button"
                                  data-testid={`reattach-btn-${att.id}`}
                                  onClick={() => {
                                    reattachTargetIdRef.current = att.id;
                                    reattachInputRef.current?.click();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-[10.5px] font-extrabold text-amber-950 hover:bg-amber-100"
                                >
                                  <Upload className="h-3 w-3" />
                                  <span>إعادة إرفاق الملف</span>
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="text-[10px] font-bold text-[#0E6B4E]">
                                  {LOCAL_RECEIPT_STATUS_LABEL}
                                </span>
                                {liveUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isImage) {
                                        setLightboxItem({
                                          title: att.fileName,
                                          url: liveUrl,
                                          note: att.note,
                                        });
                                      } else {
                                        window.open(liveUrl, "_blank");
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#0E6B4E] hover:underline"
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>{isPdf ? "فتح PDF" : "معاينة كبيرة"}</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 6. FINAL DECLARATIONS CHECKLIST */}
              <section
                id="review-sec-declarations"
                data-testid="final-declarations-card"
                className={`rounded-2xl border p-5 shadow-xs space-y-3.5 ${cardCls}`}
              >
                <div className="flex items-center gap-2.5 border-b border-stone-200 pb-3 dark:border-stone-800">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0E6B4E]/15 text-[#0E6B4E]">
                    <FileCheck2 className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-black">التحقق النهائي قبل الإرسال</h2>
                    <p className="text-[11px] text-stone-500">
                      إقرارات مراجعة مقدم الطلب مع العميل (تُعاد المطالبة بها تلقائياً عند
                      تعديل أي مواصفات)
                    </p>
                  </div>
                </div>

                {specsChangedSinceDeclaration &&
                  (declarations.reviewedDimensionsWithCustomer ||
                    declarations.reviewedColorsAndModels) && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-bold text-amber-950">
                      تم تعديل بيانات أو مواصفات الطلب بعد الإقرار السابق — يرجى إعادة تأكيد
                      الإقرارين أدناه.
                    </div>
                  )}

                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs font-bold transition ${
                  dimsChecked
                    ? "border-[#0E6B4E] bg-emerald-50/60 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"
                    : softBoxCls
                }`}>
                  <input
                    type="checkbox"
                    data-testid="decl-dimensions-checkbox"
                    checked={dimsChecked}
                    onChange={(e) =>
                      updateDeclaration({
                        reviewedDimensionsWithCustomer: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#0E6B4E]"
                  />
                  <span>أؤكد أنني راجعت جميع مقاسات الأبواب مع العميل.</span>
                </label>

                <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs font-bold transition ${
                  colorsChecked
                    ? "border-[#0E6B4E] bg-emerald-50/60 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100"
                    : softBoxCls
                }`}>
                  <input
                    type="checkbox"
                    data-testid="decl-colors-checkbox"
                    checked={colorsChecked}
                    onChange={(e) =>
                      updateDeclaration({
                        reviewedColorsAndModels: e.target.checked,
                      })
                    }
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#0E6B4E]"
                  />
                  <span>أؤكد أنني راجعت الألوان والموديلات والتشطيبات المطلوبة.</span>
                </label>

                <p className="text-[11px] text-stone-500">
                  ملاحظة: هذه الإقرارات تؤكد مراجعة الطلب مع العميل ولا تعني اعتماد المصنع
                  الفني أو بدء الإنتاج؛ يخضع الطلب لمراجعة فريق سنديان بعد الإرسال.
                </p>
              </section>
            </div>

            {/* ============================================================ */}
            {/* STICKY FINANCIAL SUMMARY & READINESS SIDEBAR (4 cols on lg+) */}
            {/* ============================================================ */}
            <aside className="space-y-4 lg:sticky lg:top-28 lg:col-span-4">
              {/* Financial Summary Card */}
              <div
                data-testid="financial-summary-card"
                className={`rounded-2xl border p-5 shadow-sm space-y-4 ${cardCls}`}
              >
                <div className="flex items-center justify-between border-b border-stone-200 pb-3 dark:border-stone-800">
                  <h2 className="text-base font-black">الملخص المالي والإجماليات</h2>
                  <span className="rounded-full bg-[#B87A3D]/15 px-2.5 py-0.5 text-[10px] font-extrabold text-[#99612B] dark:text-[#D19A5E]">
                    تقديري
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">إجمالي البنود قبل الضريبة</span>
                    <span
                      dir="ltr"
                      data-testid="fin-subtotal"
                      className="font-mono font-bold"
                    >
                      {formatSarFromHalala(evaluation.financials.subtotalHalala)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-stone-500">ضريبة القيمة المضافة (15%)</span>
                    <span dir="ltr" data-testid="fin-vat" className="font-mono font-bold">
                      {formatSarFromHalala(evaluation.financials.vatHalala)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between border-t border-stone-200 pt-2.5 text-sm dark:border-stone-800">
                    <span className="font-black">الإجمالي شامل الضريبة</span>
                    <span
                      dir="ltr"
                      data-testid="fin-grand-total"
                      className="font-mono text-base font-black text-[#0E6B4E]"
                    >
                      {formatSarFromHalala(evaluation.financials.grandTotalHalala)}
                    </span>
                  </div>

                  <div className={`space-y-2 rounded-xl border p-3 ${softBoxCls}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-stone-600 dark:text-stone-300">
                        الدفعة المقدمة المسجلة
                      </span>
                      <span
                        dir="ltr"
                        data-testid="fin-recorded-deposit"
                        className="font-mono font-extrabold text-[#99612B] dark:text-[#D19A5E]"
                      >
                        {formatSarFromHalala(
                          evaluation.financials.recordedDepositHalala
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-stone-600 dark:text-stone-300">
                        المتبقي الحسابي بعد الدفعة المسجلة
                      </span>
                      <span
                        dir="ltr"
                        data-testid="fin-arithmetic-remaining"
                        className="font-mono font-bold"
                      >
                        {formatSarFromHalala(
                          evaluation.financials.arithmeticRemainingHalala
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-t border-stone-200 pt-2 dark:border-stone-700">
                      <span className="font-extrabold">الرصيد غير المسدد المؤكد</span>
                      <span
                        dir="ltr"
                        data-testid="fin-confirmed-unpaid"
                        className="font-mono font-black"
                      >
                        {formatSarFromHalala(
                          evaluation.financials.confirmedUnpaidBalanceHalala
                        )}
                      </span>
                    </div>
                    <p className="text-[10.5px] leading-relaxed text-stone-500">
                      الرصيد غير المسدد المؤكد لا يخصم الدفعات المعلقة أو النقد مع المندوب قبل
                      التأكيد المالي الرسمي.
                    </p>
                  </div>
                </div>

                {/* Mandatory Estimated Pricing Tag */}
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] font-bold text-amber-950">
                  {ESTIMATED_PRICING_NOTICE}
                </div>

                {/* Order Readiness Status Box */}
                <div
                  data-testid="order-readiness-box"
                  className={`rounded-2xl border p-3.5 text-xs ${
                    evaluation.canSubmit
                      ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                      : "border-rose-300 bg-rose-50 text-rose-950"
                  }`}
                >
                  <div className="flex items-center gap-2 font-black">
                    {evaluation.canSubmit ? (
                      <>
                        <ShieldCheck className="h-5 w-5 text-[#0E6B4E]" />
                        <span>جاهز للإرسال</span>
                      </>
                    ) : (
                      <>
                        <ShieldAlert className="h-5 w-5 text-rose-700" />
                        <span>
                          يتبقى {evaluation.missingRequirements.length} متطلبات قبل الإرسال
                        </span>
                      </>
                    )}
                  </div>

                  {!evaluation.canSubmit && (
                    <ul className="mt-2.5 space-y-1.5">
                      {evaluation.missingRequirements.map((req) => (
                        <li
                          key={req.code}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span>• {req.labelAr}</span>
                          <button
                            type="button"
                            onClick={() => scrollToSection(req.sectionAnchor)}
                            className="shrink-0 font-extrabold text-rose-800 underline underline-offset-2"
                          >
                            انتقال
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Primary Submit CTA */}
                <button
                  type="button"
                  disabled={!evaluation.canSubmit || submitting}
                  data-testid="submit-for-review-btn"
                  onClick={() => setShowConfirmModal(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-5 py-3.5 text-sm font-black text-white shadow-sm transition hover:bg-[#0a553d] disabled:cursor-not-allowed disabled:bg-stone-400"
                >
                  <Send className="h-4 w-4" />
                  <span>إرسال للمراجعة</span>
                </button>
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* MOBILE STICKY BOTTOM SUMMARY BAR (< lg) */}
      {!submittedOrder && (
        <div
          className={`fixed inset-x-0 bottom-0 z-30 border-t px-4 py-3 shadow-xl lg:hidden ${
            darkMode
              ? "border-stone-800 bg-[#171412]/95 text-white"
              : "border-[#E5DDD0] bg-white/95 text-[#171412]"
          }`}
        >
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div>
              <div className="text-[10.5px] text-stone-500">
                الإجمالي التقديري ({evaluation.draftEval.totalUnits} باب)
              </div>
              <div dir="ltr" className="font-mono text-sm font-black text-[#0E6B4E]">
                {formatSarFromHalala(evaluation.financials.grandTotalHalala)}
              </div>
            </div>
            <button
              type="button"
              disabled={!evaluation.canSubmit || submitting}
              onClick={() => setShowConfirmModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-black text-white disabled:bg-stone-400"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {evaluation.canSubmit
                  ? "إرسال للمراجعة"
                  : `يتبقى ${evaluation.missingRequirements.length} متطلبات`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 1: FINAL SUBMISSION CONFIRMATION                             */}
      {/* ================================================================== */}
      {showConfirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد إرسال الطلب"
          data-testid="confirm-submission-modal"
        >
          <div className={`w-full max-w-lg rounded-3xl border p-6 shadow-2xl space-y-4 ${cardCls}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">تأكيد إرسال الطلب</h3>
                <p className="mt-1 text-xs leading-relaxed text-stone-500">
                  سيتم إرسال الطلب إلى فريق سنديان للمراجعة والتحقق من المواصفات قبل
                  الاعتماد والإنتاج.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirmModal(false)}
                aria-label="إغلاق النافذة"
                className="rounded-lg p-1.5 hover:bg-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className={`grid grid-cols-2 gap-3 rounded-2xl border p-4 text-xs ${softBoxCls}`}>
              <div>
                <span className="text-stone-500">العميل:</span>
                <div className="mt-0.5 font-extrabold">{draft.customer?.name}</div>
              </div>
              <div>
                <span className="text-stone-500">البنود / الأبواب:</span>
                <div className="mt-0.5 font-mono font-extrabold">
                  {evaluation.draftEval.totalLines} بنود / {evaluation.draftEval.totalUnits} باب
                </div>
              </div>
              <div>
                <span className="text-stone-500">الإجمالي التقديري شامل الضريبة:</span>
                <div dir="ltr" className="mt-0.5 text-right font-mono font-black text-[#0E6B4E]">
                  {formatSarFromHalala(evaluation.financials.grandTotalHalala)}
                </div>
              </div>
              <div>
                <span className="text-stone-500">الدفعة المقدمة المسجلة:</span>
                <div dir="ltr" className="mt-0.5 text-right font-mono font-extrabold">
                  {formatSarFromHalala(evaluation.financials.recordedDepositHalala)}
                </div>
              </div>
              <div className="col-span-2">
                <span className="text-stone-500">التحذيرات التي تم الإقرار بها: </span>
                <strong className="font-mono">{evaluation.activeWarnings.length}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
              بعد الإرسال، قد تتطلب التعديلات اللاحقة إعادة مراجعة الطلب. تصبح حالة الطلب
              «مرسل» فقط وليس «معتمد» أو «قيد الإنتاج».
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                data-testid="cancel-confirm-modal-btn"
                onClick={() => setShowConfirmModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:hover:bg-stone-800"
              >
                العودة للمراجعة
              </button>
              <button
                type="button"
                disabled={submitting || !evaluation.canSubmit}
                data-testid="confirm-send-order-btn"
                onClick={() => void handleConfirmSubmission()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-black text-white hover:bg-[#0a553d] disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>جارٍ إرسال الطلب...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>تأكيد الإرسال</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 2: IMPORT ORDER DRAFT JSON                                   */}
      {/* ================================================================== */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="استيراد مسودة JSON"
          data-testid="import-draft-modal"
        >
          <div className={`w-full max-w-lg rounded-3xl border p-5 shadow-2xl space-y-3.5 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">استيراد مسودة من الشاشة 03 (JSON)</h3>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                aria-label="إغلاق"
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-stone-500">
              اختر ملف JSON المصدّر من معالج الأبواب أو الصق محتواه أدناه. لن تُستبدل
              البيانات الحالية بأي ملف غير صالح.
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="block w-full text-xs file:ml-3 file:rounded-lg file:border-0 file:bg-[#171412] file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white"
            />
            <textarea
              rows={6}
              dir="ltr"
              data-testid="import-json-textarea"
              value={importJsonText}
              onChange={(e) => {
                setImportJsonText(e.target.value);
                setImportError(null);
              }}
              placeholder='{"schemaVersion": "1.0.0", "draftId": "DFT-...", "lines": [...]}'
              className={`w-full rounded-xl border p-3 font-mono text-xs ${
                darkMode
                  ? "border-stone-700 bg-stone-950 text-white"
                  : "border-stone-300 bg-[#FAF8F5] text-[#171412]"
              }`}
            />
            {importError && (
              <div
                data-testid="import-json-error"
                className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-bold text-rose-900"
              >
                {importError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={!importJsonText.trim()}
                data-testid="confirm-import-json-btn"
                onClick={handleImportJsonConfirm}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-40"
              >
                تحقق واستيراد المسودة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 3: LOCAL CUSTOMER QUICK-EDIT                                 */}
      {/* ================================================================== */}
      {showCustomerEditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="تعديل بيانات العميل محلياً"
        >
          <div className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl space-y-3.5 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">تعديل بيانات العميل (ضمن جلسة المراجعة)</h3>
              <button
                type="button"
                onClick={() => setShowCustomerEditModal(false)}
                className="rounded-lg p-1 hover:bg-black/5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-[11px] text-stone-500">
              يحدّث هذا النموذج بيانات العميل في مسودة المراجعة الحالية محلياً. لتحديث سجل
              العملاء المركزي، انتقل إلى الخطوة 1 في الشاشة 03.
            </p>
            <div className="space-y-2.5 text-xs">
              <div>
                <label className="mb-1 block font-bold">اسم العميل</label>
                <input
                  type="text"
                  value={custForm.name}
                  onChange={(e) => setCustForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">رقم الجوال السعودي</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={custForm.mobile}
                  onChange={(e) => setCustForm((p) => ({ ...p, mobile: e.target.value }))}
                  placeholder="0504421100"
                  className="w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">المدينة</label>
                <input
                  type="text"
                  value={custForm.city}
                  onChange={(e) => setCustForm((p) => ({ ...p, city: e.target.value }))}
                  className="w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold">العنوان</label>
                <input
                  type="text"
                  value={custForm.address}
                  onChange={(e) =>
                    setCustForm((p) => ({ ...p, address: e.target.value }))
                  }
                  className="w-full rounded-xl border border-stone-300 bg-transparent px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomerEditModal(false)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft((prev) => ({
                    ...prev,
                    customer: { ...custForm },
                    updatedAt: new Date().toISOString(),
                  }));
                  setDirtyLocalChanges(true);
                  setShowCustomerEditModal(false);
                  notify("success", "تم تحديث بيانات العميل في مسودة المراجعة الحالية.");
                }}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
              >
                حفظ البيانات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 4: UNSAVED LOCAL CHANGES GUARD ON BACK NAVIGATION            */}
      {/* ================================================================== */}
      {leaveWarningHref && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className={`w-full max-w-md rounded-3xl border p-5 shadow-2xl space-y-3.5 ${cardCls}`}>
            <h3 className="text-base font-black">تنبيه قبل الرجوع إلى معالج الأبواب</h3>
            <p className="text-xs leading-relaxed text-stone-500">
              لديك تعديلات محلية على بيانات الدفعة المقدمة أو المرفقات أو بيانات العميل في
              جلسة المراجعة الحالية. يُنصح بتصدير المسودة كملف JSON قبل الانتقال لتفادي فقدان
              أي تعديلات محلية.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setLeaveWarningHref(null)}
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs font-bold"
              >
                البقاء في المراجعة
              </button>
              <button
                type="button"
                onClick={() => handleExportCurrentDraftJson()}
                className="rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3.5 py-2 text-xs font-extrabold text-[#99612B]"
              >
                تصدير المسودة JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = leaveWarningHref;
                  setLeaveWarningHref(null);
                  router.push(target);
                }}
                className="rounded-xl bg-[#171412] px-4 py-2 text-xs font-extrabold text-white"
              >
                متابعة الرجوع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 5: IMAGE LIGHTBOX PREVIEW (ZOOM + ESCAPE)                    */}
      {/* ================================================================== */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`معاينة ${lightboxItem.title}`}
          onClick={() => {
            setLightboxItem(null);
            setLightboxZoomed(false);
          }}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-auto rounded-2xl bg-[#171412] p-4 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-4">
              <div>
                <div className="text-sm font-bold">{lightboxItem.title}</div>
                {lightboxItem.note && (
                  <div className="text-[11px] text-stone-400">{lightboxItem.note}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLightboxZoomed((z) => !z)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
                >
                  {lightboxZoomed ? (
                    <>
                      <ZoomOut className="h-4 w-4" /> تصغير
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-4 w-4" /> تكبير
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxItem(null);
                    setLightboxZoomed(false);
                  }}
                  aria-label="إغلاق المعاينة"
                  className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxItem.url}
              alt={lightboxItem.title}
              className={`mx-auto rounded-xl object-contain transition-transform ${
                lightboxZoomed ? "max-w-none scale-125" : "max-h-[72vh] w-auto"
              }`}
            />
          </div>
        </div>
      )}
    </SindeanAppShell>
  );
}
