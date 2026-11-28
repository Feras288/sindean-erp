"use client";

import React, { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpLeft,
  Bookmark,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileJson,
  FileSpreadsheet,
  FileText,
  Headphones,
  MessageSquarePlus,
  Moon,
  Paperclip,
  Phone,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import type { DoorColorCode, DoorModelCode } from "@/domain/cpq/types";
import {
  ALLOWED_RECEIPT_MIME_TYPES,
  ALLOWED_SUPPORT_PHOTO_MIME_TYPES,
  MAX_SUPPORT_PHOTOS,
  MAX_UPLOAD_SIZE_BYTES,
  PORTAL_ARCHITRAVE_LABELS_AR,
  PORTAL_FACTORY_BRAND,
  PORTAL_FINISH_VISUAL_PRESETS,
  PORTAL_FRAME_LABELS_AR,
  PORTAL_LOCK_LABELS_AR,
  PORTAL_MODEL_LABELS_AR,
  PORTAL_PAYMENT_METHOD_META,
  PORTAL_PAYMENT_STATUS_META,
  PORTAL_SUPPORT_CATEGORIES,
  PORTAL_SUPPORT_STATUS_META,
} from "@/domain/portal/config";
import {
  formatPortalDateAr,
  formatPortalDateTimeAr,
  formatPortalSar,
} from "@/domain/portal/engine";
import type {
  PortalAccountSubTab,
  PortalDraftConfigDto,
  PortalOrderDraftDto,
  PortalPaymentMethodKey,
  PortalPaymentRecordDto,
  PortalSavedTemplateDto,
  PortalSupportCategoryKey,
  PortalSupportTicketDto,
  PortalWorkspaceResponse,
} from "@/domain/portal/types";
import { DoorTemplatePreviewSvg } from "./PortalVisuals";

interface PortalAccountSectionProps {
  workspace: PortalWorkspaceResponse;
  activeSubTab: PortalAccountSubTab;
  onChangeSubTab: (tab: PortalAccountSubTab) => void;
  preselectedPaymentOrderCode: string | null;
  preselectedTicketOrderCode: string | null;
  selectedTicketId: string | null;
  onSelectTicketId: (id: string | null) => void;
  busyAction: string | null;
  onOpenOrder: (orderCode: string) => void;
  onAction: (
    payload: Record<string, unknown>
  ) => Promise<{ ok: boolean; messageAr?: string; meta?: Record<string, unknown> }>;
  onExportJson: (
    scope: "FULL_ACCOUNT" | "PAYMENTS" | "SUPPORT_TICKETS" | "DRAFTS"
  ) => Promise<void>;
}

const SUB_TABS: Array<{
  key: PortalAccountSubTab;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "profile", labelAr: "معلومات حسابي", icon: User },
  { key: "statement", labelAr: "كشف الحساب", icon: FileSpreadsheet },
  { key: "payments", labelAr: "الدفعات", icon: CreditCard },
  { key: "drafts", labelAr: "مسوداتي", icon: FileText },
  { key: "templates", labelAr: "قوالبي المحفوظة", icon: Bookmark },
  { key: "support", labelAr: "الشكاوى والملاحظات", icon: Headphones },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PortalAccountSection({
  workspace,
  activeSubTab,
  onChangeSubTab,
  preselectedPaymentOrderCode,
  preselectedTicketOrderCode,
  selectedTicketId,
  onSelectTicketId,
  busyAction,
  onOpenOrder,
  onAction,
  onExportJson,
}: PortalAccountSectionProps) {
  const router = useRouter();
  const {
    portalUser,
    linkedAccount,
    permissions,
    orders,
    drafts,
    savedTemplates,
    statement,
    payments,
    supportTickets,
    finishes,
  } = workspace;

  // Statement period filter
  const [statementPeriod, setStatementPeriod] = useState<
    "all" | "30" | "90"
  >("all");
  const [previewReceiptPayment, setPreviewReceiptPayment] =
    useState<PortalPaymentRecordDto | null>(null);

  // Payment registration form state
  const payableOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.isCurrentAccountBillingParty &&
          (o.approvedTotalMinor ?? 0) > 0 &&
          (o.unpaidBalanceMinor ?? 0) > 0
      ),
    [orders]
  );

  const [showPaymentForm, setShowPaymentForm] = useState(
    Boolean(preselectedPaymentOrderCode)
  );
  const [payOrderCode, setPayOrderCode] = useState(
    preselectedPaymentOrderCode ?? payableOrders[0]?.orderId ?? ""
  );
  const [payAmountSar, setPayAmountSar] = useState("");
  const [payMethod, setPayMethod] =
    useState<PortalPaymentMethodKey>("BANK_TRANSFER");
  const [payReference, setPayReference] = useState("");
  const [payDate, setPayDate] = useState(workspace.generatedAt.slice(0, 10));
  const [payNotes, setPayNotes] = useState("");
  const [payReceiptFile, setPayReceiptFile] = useState<{
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    previewDataUrl: string | null;
  } | null>(null);
  const [payFormError, setPayFormError] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  // Sync preselected payment order when triggered from Order Modal
  React.useEffect(() => {
    if (preselectedPaymentOrderCode) {
      setPayOrderCode(preselectedPaymentOrderCode);
      setShowPaymentForm(true);
    }
  }, [preselectedPaymentOrderCode]);

  // Draft rename / edit state
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftTitle, setEditingDraftTitle] = useState("");
  const [confirmDeleteDraftId, setConfirmDeleteDraftId] = useState<
    string | null
  >(null);

  // Template reuse modal (handles Scenario 9 live validation + alternative finish!)
  const [reuseTemplate, setReuseTemplate] =
    useState<PortalSavedTemplateDto | null>(null);
  const [reuseOverrideFinish, setReuseOverrideFinish] =
    useState<DoorColorCode | null>(null);
  const [reuseQty, setReuseQty] = useState(1);
  const [reuseError, setReuseError] = useState<string | null>(null);
  const [showNewTemplateForm, setShowNewTemplateForm] = useState(false);
  const [newTplTitle, setNewTplTitle] = useState("");
  const [newTplModel, setNewTplModel] = useState<DoorModelCode>("FLAT");
  const [newTplFinish, setNewTplFinish] =
    useState<DoorColorCode>("snow_white");
  const [newTplWidth, setNewTplWidth] = useState(900);
  const [newTplHeight, setNewTplHeight] = useState(2100);
  const [newTplLock, setNewTplLock] = useState<
    "standard" | "privacy" | "special_heavy"
  >("standard");
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [editingTemplateTitle, setEditingTemplateTitle] = useState("");
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<
    string | null
  >(null);

  // Support ticket form state
  const [showTicketForm, setShowTicketForm] = useState(
    Boolean(preselectedTicketOrderCode)
  );
  const [tkOrderCode, setTkOrderCode] = useState(
    preselectedTicketOrderCode ?? orders[0]?.orderId ?? ""
  );
  const [tkCategory, setTkCategory] =
    useState<PortalSupportCategoryKey>("ORDER_INQUIRY");
  const [tkTitle, setTkTitle] = useState("");
  const [tkDescription, setTkDescription] = useState("");
  const [tkPhone, setTkPhone] = useState(linkedAccount.mobile ?? "");
  const [tkAttachments, setTkAttachments] = useState<
    Array<{
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      previewDataUrl: string | null;
    }>
  >([]);
  const [tkFormError, setTkFormError] = useState<string | null>(null);
  const ticketPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [replyText, setReplyText] = useState("");

  React.useEffect(() => {
    if (preselectedTicketOrderCode) {
      setTkOrderCode(preselectedTicketOrderCode);
      setShowTicketForm(true);
    }
  }, [preselectedTicketOrderCode]);

  // JSON Import state
  const [importJsonText, setImportJsonText] = useState("");
  const [importPreviewMeta, setImportPreviewMeta] = useState<{
    summary: Record<string, number>;
    warningsAr: string[];
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const activeTicket: PortalSupportTicketDto | null = useMemo(
    () =>
      supportTickets.find((t) => t.ticketId === selectedTicketId) ?? null,
    [supportTickets, selectedTicketId]
  );

  // Filtered statement payments by period
  const filteredStatementPayments = useMemo(() => {
    if (statementPeriod === "all") return statement.payments;
    const days = Number(statementPeriod);
    const nowMs = new Date(workspace.generatedAt).getTime();
    return statement.payments.filter(
      (p) => nowMs - new Date(p.recordedAt).getTime() <= days * 86_400_000
    );
  }, [statement.payments, statementPeriod, workspace.generatedAt]);

  // Receipt File Selection Handler (strictly rejects SVG/HTML & validates size)
  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPayFormError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_RECEIPT_MIME_TYPES.has(file.type.toLowerCase())) {
      setPayFormError(
        "نوع الملف غير مدعوم. يُسمح فقط بـ JPG أو PNG أو WebP أو PDF (يُمنع رفع SVG أو HTML)."
      );
      e.target.value = "";
      return;
    }
    if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
      setPayFormError("حجم الملف يتجاوز 5 ميجابايت كحد أقصى.");
      e.target.value = "";
      return;
    }
    if (file.type === "application/pdf") {
      setPayReceiptFile({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        previewDataUrl: null,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPayReceiptFile({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        previewDataUrl: typeof reader.result === "string" ? reader.result : null,
      });
    };
    reader.readAsDataURL(file);
  };

  // Support Photo Selection Handler
  const handleSupportPhotosChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    setTkFormError(null);
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (tkAttachments.length + files.length > MAX_SUPPORT_PHOTOS) {
      setTkFormError(`الحد الأقصى للصور المرفقة هو ${MAX_SUPPORT_PHOTOS} صور.`);
      e.target.value = "";
      return;
    }

    for (const file of files) {
      if (!ALLOWED_SUPPORT_PHOTO_MIME_TYPES.has(file.type.toLowerCase())) {
        setTkFormError(
          `الملف «${file.name}» غير مقبول. يُسمح فقط بصور JPG أو PNG أو WebP.`
        );
        continue;
      }
      if (file.size <= 0 || file.size > MAX_UPLOAD_SIZE_BYTES) {
        setTkFormError(`حجم الصورة «${file.name}» يتجاوز 5 ميجابايت.`);
        continue;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setTkAttachments((prev) => [
          ...prev.slice(0, MAX_SUPPORT_PHOTOS - 1),
          {
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            previewDataUrl:
              typeof reader.result === "string" ? reader.result : null,
          },
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = "";
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayFormError(null);

    const sarNum = Number(payAmountSar);
    if (!Number.isFinite(sarNum) || sarNum <= 0) {
      setPayFormError("يرجى إدخال مبلغ دفعة صحيح أكبر من صفر.");
      return;
    }
    const methodMeta = PORTAL_PAYMENT_METHOD_META[payMethod];
    if (methodMeta.requiresReceipt && !payReceiptFile) {
      setPayFormError(
        `طريقة الدفع «${methodMeta.labelAr}» تتطلب إرفاق صورة إيصال قبل التسجيل.`
      );
      return;
    }
    const amountMinor = Math.round(sarNum * 100);
    const res = await onAction({
      action: "REGISTER_PAYMENT",
      orderCode: payOrderCode,
      amountMinor,
      method: payMethod,
      reference: payReference.trim(),
      paidAt: new Date(`${payDate}T12:00:00+03:00`).toISOString(),
      notesAr: payNotes.trim() || null,
      receiptFile: payReceiptFile,
    });

    if (!res.ok) {
      setPayFormError(res.messageAr ?? "تعذر تسجيل الدفعة.");
      return;
    }

    setPayAmountSar("");
    setPayReference("");
    setPayNotes("");
    setPayReceiptFile(null);
    setShowPaymentForm(false);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setTkFormError(null);
    if (tkTitle.trim().length < 4) {
      setTkFormError("يرجى إدخال عنوان واضح للبلاغ (4 أحرف على الأقل).");
      return;
    }
    if (tkDescription.trim().length < 10) {
      setTkFormError(
        "يرجى كتابة تفاصيل واضحة للشكوى أو الملاحظة (10 أحرف على الأقل)."
      );
      return;
    }
    const res = await onAction({
      action: "SUBMIT_SUPPORT_TICKET",
      orderCode: tkOrderCode,
      category: tkCategory,
      title: tkTitle.trim(),
      description: tkDescription.trim(),
      contactPhone: tkPhone.trim() || null,
      attachments: tkAttachments,
    });
    if (!res.ok) {
      setTkFormError(res.messageAr ?? "تعذر إرسال الشكوى.");
      return;
    }
    setTkTitle("");
    setTkDescription("");
    setTkAttachments([]);
    setShowTicketForm(false);
  };

  const handleExportSinglePaymentJson = (payment: PortalPaymentRecordDto) => {
    const safeRecord = {
      schemaVersion: workspace.schemaVersion,
      exportedAt: workspace.generatedAt,
      exportType: "PORTAL_SINGLE_PAYMENT_SUBMISSION",
      linkedAccountId: linkedAccount.accountId,
      payment: {
        ...payment,
        receiptMetadata: payment.receiptMetadata
          ? {
              hasFile: payment.receiptMetadata.hasFile,
              fileName: payment.receiptMetadata.fileName,
              mimeType: payment.receiptMetadata.mimeType,
              sizeBytes: payment.receiptMetadata.sizeBytes,
              imageOmittedNoticeAr:
                "تم استبعاد محتوى الصورة الثنائي من ملف JSON.",
            }
          : null,
      },
    };
    const blob = new Blob([JSON.stringify(safeRecord, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-payment-${payment.paymentId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSingleDraftJson = (draft: PortalOrderDraftDto) => {
    const payload = {
      schemaVersion: workspace.schemaVersion,
      exportedAt: workspace.generatedAt,
      linkedAccountId: linkedAccount.accountId,
      draft,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-draft-${draft.draftId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label="قسم حسابي والخدمات الشخصية" className="space-y-5">
      {/* Account Identity Header Card */}
      <div className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-industrial to-emerald-700 text-lg font-bold text-white shadow-sm">
              {portalUser.avatarInitials}
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-lg font-bold text-oak-ink dark:text-stone-100">
                  {linkedAccount.displayName}
                </h2>
                <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  {portalUser.roleTitleAr}
                </span>
              </div>
              <p className="text-xs text-oak-muted dark:text-stone-400">
                المستخدم: {portalUser.displayName} ·{" "}
                <span dir="ltr" className="font-mono">
                  {linkedAccount.accountId}
                </span>
                {linkedAccount.mobile ? (
                  <>
                    {" "}
                    ·{" "}
                    <span dir="ltr" className="font-mono">
                      {linkedAccount.mobile}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onExportJson("FULL_ACCOUNT")}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3.5 py-2 text-xs font-semibold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
            >
              <Download className="h-3.5 w-3.5 text-emerald-industrial" />
              تصدير بيانات بوابتي JSON
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Navigation Pills (Scrollable cleanly inside container on mobile) */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.key;
          const badge =
            tab.key === "drafts"
              ? drafts.length
              : tab.key === "templates"
                ? savedTemplates.length
                : tab.key === "support"
                  ? supportTickets.filter(
                      (t) => t.status !== "RESOLVED" && t.status !== "CLOSED"
                    ).length
                  : tab.key === "payments"
                    ? payments.filter((p) => p.status === "PENDING_CONFIRMATION")
                        .length
                    : 0;

          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onChangeSubTab(tab.key)}
              className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-2xl border px-4 py-2 text-xs font-bold transition ${
                active
                  ? "border-emerald-industrial bg-emerald-industrial text-white shadow-xs"
                  : "border-stone-sand bg-white text-oak-ink hover:bg-stone-warm dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200"
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.labelAr}
              {badge > 0 ? (
                <span
                  dir="ltr"
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-stone-warm text-oak-ink dark:bg-stone-800 dark:text-stone-200"
                  }`}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* =================================================================== */}
      {/* SUB-TAB 1: PROFILE, DISPLAY PREFERENCES, SUPPORT & JSON IMPORT/EXPORT */}
      {/* =================================================================== */}
      {activeSubTab === "profile" ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="space-y-4 rounded-3xl border border-stone-sand bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                بيانات الحساب التجاري والارتباط
              </h3>
              <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-2xl bg-stone-alabaster p-3 dark:bg-stone-950">
                  <dt className="text-oak-muted dark:text-stone-400">
                    اسم الحساب التجاري
                  </dt>
                  <dd className="mt-1 font-bold text-oak-ink dark:text-stone-100">
                    {linkedAccount.displayName}
                  </dd>
                </div>
                <div className="rounded-2xl bg-stone-alabaster p-3 dark:bg-stone-950">
                  <dt className="text-oak-muted dark:text-stone-400">
                    نوع الحساب والمعرف
                  </dt>
                  <dd className="mt-1 font-bold text-oak-ink dark:text-stone-100">
                    {portalUser.roleTitleAr} ·{" "}
                    <span dir="ltr" className="font-mono">
                      {linkedAccount.accountId}
                    </span>
                  </dd>
                </div>
                <div className="rounded-2xl bg-stone-alabaster p-3 dark:bg-stone-950">
                  <dt className="text-oak-muted dark:text-stone-400">المدينة</dt>
                  <dd className="mt-1 font-bold text-oak-ink dark:text-stone-100">
                    {linkedAccount.city}
                  </dd>
                </div>
                <div className="rounded-2xl bg-stone-alabaster p-3 dark:bg-stone-950">
                  <dt className="text-oak-muted dark:text-stone-400">
                    الجوال المصرح بعرضه
                  </dt>
                  <dd
                    dir="ltr"
                    className="mt-1 text-right font-mono font-bold text-oak-ink dark:text-stone-100"
                  >
                    {linkedAccount.mobile ?? "—"}
                  </dd>
                </div>
              </dl>

              <div className="rounded-2xl border border-stone-sand/80 bg-stone-warm/50 p-3.5 text-xs leading-relaxed text-oak-muted dark:border-stone-800 dark:bg-stone-800/60 dark:text-stone-300">
                <p className="font-bold text-oak-ink dark:text-stone-100">
                  علاقة الفوترة والصلاحية:
                </p>
                <p className="mt-1">{linkedAccount.billingRelationshipAr}</p>
                <p className="mt-1.5 text-[11px] opacity-85">
                  لتعديل البيانات التجارية الرسمية أو صلاحيات الحساب، يرجى
                  التواصل مع إدارة شركاء سنديان عبر مسار التحقق الرسمي.
                </p>
              </div>
            </div>

            {/* Display Preferences */}
            <div className="space-y-4 rounded-3xl border border-stone-sand bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                تفضيلات العرض
              </h3>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-sand p-3.5 dark:border-stone-800">
                <div>
                  <p className="text-sm font-bold text-oak-ink dark:text-stone-100">
                    مظهر الواجهة
                  </p>
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    التبديل بين الوضع الفاتح الافتراضي والوضع الداكن المريح للعين
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onAction({
                        action: "UPDATE_PREFERENCES",
                        theme: "light",
                        compactView: portalUser.preferences.compactView,
                      })
                    }
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      portalUser.preferences.theme === "light"
                        ? "border-emerald-industrial bg-emerald-industrial text-white"
                        : "border-stone-sand bg-stone-alabaster text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                    }`}
                  >
                    <Sun className="h-3.5 w-3.5" />
                    فاتح
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAction({
                        action: "UPDATE_PREFERENCES",
                        theme: "dark",
                        compactView: portalUser.preferences.compactView,
                      })
                    }
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${
                      portalUser.preferences.theme === "dark"
                        ? "border-emerald-industrial bg-emerald-industrial text-white"
                        : "border-stone-sand bg-stone-alabaster text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                    }`}
                  >
                    <Moon className="h-3.5 w-3.5" />
                    داكن
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Right/Side Column: JSON Import/Export & Partner Support */}
          <div className="space-y-4 lg:col-span-5">
            {/* JSON Export & Import Card */}
            <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <div className="flex items-center gap-2">
                <FileJson className="h-5 w-5 text-bronze-500" />
                <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                  تصدير واستيراد بيانات البوابة (JSON)
                </h3>
              </div>
              <p className="text-xs leading-relaxed text-oak-muted dark:text-stone-400">
                يُقيد التصدير بنطاق حسابك فقط ولا يتضمن طلبات حسابات أخرى أو
                أرصدة المخزون الداخلي أو BOM أو أي أسرار مصادقة.
              </p>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onExportJson("FULL_ACCOUNT")}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-bold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  كامل البوابة
                </button>
                <button
                  type="button"
                  onClick={() => onExportJson("PAYMENTS")}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-bold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  الدفعات فقط
                </button>
                <button
                  type="button"
                  onClick={() => onExportJson("SUPPORT_TICKETS")}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-bold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  الشكاوى فقط
                </button>
                <button
                  type="button"
                  onClick={() => onExportJson("DRAFTS")}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-bold text-oak-ink transition hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  المسودات فقط
                </button>
              </div>

              <div className="border-t border-stone-sand pt-3 dark:border-stone-800">
                <label className="mb-1.5 block text-xs font-bold text-oak-ink dark:text-stone-100">
                  استيراد ملف بيانات حساب JSON (مع فحص التعارض ومنع التكرار)
                </label>
                <input
                  ref={importFileRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    setImportError(null);
                    setImportPreviewMeta(null);
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") {
                        setImportJsonText(reader.result);
                      }
                    };
                    reader.readAsText(file);
                    e.target.value = "";
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => importFileRef.current?.click()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3 py-2 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    اختيار ملف JSON
                  </button>
                  {importJsonText ? (
                    <button
                      type="button"
                      disabled={busyAction === "IMPORT_PORTAL_JSON"}
                      onClick={async () => {
                        setImportError(null);
                        const res = await onAction({
                          action: "IMPORT_PORTAL_JSON",
                          rawJson: importJsonText,
                          confirmApply: false,
                        });
                        if (!res.ok) {
                          setImportError(
                            res.messageAr ?? "فشل التحقق من ملف الاستيراد."
                          );
                          return;
                        }
                        setImportPreviewMeta({
                          summary:
                            (res.meta?.summary as Record<string, number>) ?? {},
                          warningsAr:
                            (res.meta?.warningsAr as string[]) ?? [],
                        });
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-oak-ink px-3.5 py-2 text-xs font-bold text-white"
                    >
                      فحص الملف قبل الاستيراد
                    </button>
                  ) : null}
                </div>

                {importError ? (
                  <p className="mt-2 rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-medium text-rose-900">
                    {importError}
                  </p>
                ) : null}

                {importPreviewMeta ? (
                  <div className="mt-3 space-y-2 rounded-2xl border border-emerald-300 bg-emerald-50/70 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                    <p className="font-bold text-emerald-950 dark:text-emerald-200">
                      ملخص التحقق قبل التطبيق:
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-emerald-900 dark:text-emerald-300">
                      <li>
                        مسودات جديدة: {importPreviewMeta.summary.newDraftsCount ?? 0}{" "}
                        (مكرر متجاوز:{" "}
                        {importPreviewMeta.summary.skippedDuplicateDrafts ?? 0})
                      </li>
                      <li>
                        قوالب جديدة:{" "}
                        {importPreviewMeta.summary.newTemplatesCount ?? 0} (مكرر
                        متجاوز:{" "}
                        {importPreviewMeta.summary.skippedDuplicateTemplates ?? 0})
                      </li>
                      <li>
                        دفعات جديدة:{" "}
                        {importPreviewMeta.summary.newPaymentsCount ?? 0} (مكرر
                        متجاوز:{" "}
                        {importPreviewMeta.summary.skippedDuplicatePayments ?? 0})
                      </li>
                      <li>
                        شكاوى جديدة:{" "}
                        {importPreviewMeta.summary.newTicketsCount ?? 0} (مكرر
                        متجاوز:{" "}
                        {importPreviewMeta.summary.skippedDuplicateTickets ?? 0})
                      </li>
                    </ul>
                    <button
                      type="button"
                      disabled={busyAction === "IMPORT_PORTAL_JSON"}
                      onClick={async () => {
                        const res = await onAction({
                          action: "IMPORT_PORTAL_JSON",
                          rawJson: importJsonText,
                          confirmApply: true,
                        });
                        if (res.ok) {
                          setImportJsonText("");
                          setImportPreviewMeta(null);
                        } else {
                          setImportError(res.messageAr ?? "تعذر تطبيق الاستيراد.");
                        }
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-industrial px-4 py-2 text-xs font-bold text-white"
                    >
                      تأكيد استيراد السجلات الجديدة
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Partner Support Contact Card */}
            <div className="space-y-2.5 rounded-3xl border border-stone-sand bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
              <h3 className="flex items-center gap-2 text-sm font-bold text-oak-ink dark:text-stone-100">
                <Phone className="h-4 w-4 text-emerald-industrial" />
                دعم الشركاء والعملاء — {PORTAL_FACTORY_BRAND.shortAr}
              </h3>
              <p className="text-xs text-oak-muted dark:text-stone-400">
                {PORTAL_FACTORY_BRAND.supportHoursAr}
              </p>
              <div className="flex flex-wrap gap-3 text-xs font-semibold text-oak-ink dark:text-stone-200">
                <span dir="ltr" className="font-mono">
                  {PORTAL_FACTORY_BRAND.supportPhone}
                </span>
                <span dir="ltr" className="font-mono text-emerald-industrial">
                  {PORTAL_FACTORY_BRAND.supportEmail}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SUB-TAB 2: ACCOUNT STATEMENT (STRICT BILLING PARTY SEPARATION!)      */}
      {/* =================================================================== */}
      {activeSubTab === "statement" ? (
        <div className="space-y-5">
          {!statement.isAvailableForAccount ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50/80 p-6 text-center dark:border-amber-800 dark:bg-amber-950/30">
              <ShieldCheck className="mx-auto h-9 w-9 text-amber-700 dark:text-amber-400" />
              <h3 className="mt-3 text-base font-bold text-amber-950 dark:text-amber-100">
                كشف الحساب غير مرتبط مباشرةً بهذا الحساب
              </h3>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-amber-900 dark:text-amber-200">
                {statement.unavailableReasonAr}
              </p>
            </div>
          ) : (
            <>
              {/* Financial Summary Strip (Strict Separation!) */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div className="rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    إجمالي الطلبات المعتمدة
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-right font-mono text-base font-bold text-oak-ink dark:text-stone-100"
                  >
                    {formatPortalSar(statement.approvedOrdersTotalMinor)}
                  </p>
                </div>
                <div className="rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    الدفعات المؤكدة
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-right font-mono text-base font-bold text-emerald-industrial dark:text-emerald-400"
                  >
                    {formatPortalSar(statement.confirmedPaymentsTotalMinor)}
                  </p>
                </div>
                <div className="rounded-2xl border border-bronze-400/50 bg-bronze-500/5 p-4 dark:border-bronze-700/60 dark:bg-bronze-950/20">
                  <p className="text-xs font-semibold text-bronze-700 dark:text-bronze-400">
                    الرصيد غير المسدد
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-right font-mono text-base font-bold text-bronze-700 dark:text-bronze-300"
                  >
                    {formatPortalSar(statement.unpaidBalanceMinor)}
                  </p>
                </div>
                <div className="rounded-2xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    المستحق حالياً
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-right font-mono text-base font-bold text-oak-ink dark:text-stone-100"
                  >
                    {formatPortalSar(statement.currentlyDueMinor)}
                  </p>
                </div>
                <div className="col-span-2 rounded-2xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800/70 dark:bg-amber-950/30 lg:col-span-1">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                    دفعات معلقة (منفصلة)
                  </p>
                  <p
                    dir="ltr"
                    className="mt-1.5 text-right font-mono text-base font-bold text-amber-900 dark:text-amber-200"
                  >
                    {formatPortalSar(statement.pendingPaymentsTotalMinor)}
                  </p>
                </div>
              </div>

              {/* Mandatory Disclaimers */}
              <div className="space-y-1.5 rounded-2xl border border-stone-sand bg-stone-warm/60 p-4 text-xs leading-relaxed text-oak-muted dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300">
                <p className="font-semibold text-oak-ink dark:text-stone-100">
                  • {statement.pendingRuleDisclaimerAr}
                </p>
                <p>• {statement.nonZatcaDisclaimerAr}</p>
              </div>

              {/* Period filter + Print button */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: "all", label: "كامل الفترة" },
                      { key: "30", label: "آخر 30 يوماً" },
                      { key: "90", label: "آخر 90 يوماً" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setStatementPeriod(p.key)}
                      className={`min-h-9 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                        statementPeriod === p.key
                          ? "border-oak-ink bg-oak-ink text-white dark:border-stone-200 dark:bg-stone-200 dark:text-stone-900"
                          : "border-stone-sand bg-white text-oak-ink dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3.5 py-2 text-xs font-bold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100"
                  >
                    <Printer className="h-4 w-4" />
                    طباعة كشف الحساب
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeSubTab("payments");
                      setShowPaymentForm(true);
                    }}
                    className="no-print inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-industrial px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <Plus className="h-4 w-4" />
                    تسجيل دفعة
                  </button>
                </div>
              </div>

              {/* Orders Statement List (Cards on mobile, clean table inside overflow-x-auto on desktop) */}
              <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900 sm:p-5">
                <h3 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                  الطلبات المعتمدة على ذمة الحساب ({statement.orders.length})
                </h3>
                <div className="space-y-2.5 md:hidden">
                  {statement.orders.map((ord) => (
                    <div
                      key={ord.orderCode}
                      className="space-y-2 rounded-2xl border border-stone-sand/80 bg-stone-alabaster p-3.5 dark:border-stone-800 dark:bg-stone-950"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenOrder(ord.orderCode)}
                          dir="ltr"
                          className="font-mono text-sm font-bold text-emerald-industrial underline-offset-2 hover:underline"
                        >
                          {ord.orderCode}
                        </button>
                        <span className="rounded-full bg-stone-warm px-2.5 py-0.5 text-[11px] font-semibold text-oak-ink dark:bg-stone-800 dark:text-stone-200">
                          {ord.paymentStatusLabelAr}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-oak-muted dark:text-stone-400">
                        {ord.projectName}
                      </p>
                      <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                        <div>
                          <span className="block text-oak-muted">المعتمد</span>
                          <span dir="ltr" className="font-mono font-bold">
                            {formatPortalSar(ord.approvedTotalMinor)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-oak-muted">المؤكد</span>
                          <span
                            dir="ltr"
                            className="font-mono font-bold text-emerald-industrial"
                          >
                            {formatPortalSar(ord.confirmedPaidMinor)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-oak-muted">المتبقي</span>
                          <span
                            dir="ltr"
                            className="font-mono font-bold text-bronze-600"
                          >
                            {formatPortalSar(ord.unpaidBalanceMinor)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[640px] text-right text-xs">
                    <thead>
                      <tr className="border-b border-stone-sand text-oak-muted dark:border-stone-800 dark:text-stone-400">
                        <th className="py-2.5 font-semibold">رقم الطلب</th>
                        <th className="py-2.5 font-semibold">المشروع</th>
                        <th className="py-2.5 font-semibold">المعتمد</th>
                        <th className="py-2.5 font-semibold">المدفوع المؤكد</th>
                        <th className="py-2.5 font-semibold">المتبقي</th>
                        <th className="py-2.5 font-semibold">حالة السداد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-sand/70 dark:divide-stone-800">
                      {statement.orders.map((ord) => (
                        <tr key={ord.orderCode}>
                          <td className="py-3">
                            <button
                              type="button"
                              onClick={() => onOpenOrder(ord.orderCode)}
                              dir="ltr"
                              className="font-mono font-bold text-emerald-industrial hover:underline"
                            >
                              {ord.orderCode}
                            </button>
                          </td>
                          <td className="py-3 text-oak-ink dark:text-stone-200">
                            {ord.projectName}
                          </td>
                          <td dir="ltr" className="py-3 text-right font-mono">
                            {formatPortalSar(ord.approvedTotalMinor)}
                          </td>
                          <td
                            dir="ltr"
                            className="py-3 text-right font-mono font-semibold text-emerald-industrial"
                          >
                            {formatPortalSar(ord.confirmedPaidMinor)}
                          </td>
                          <td
                            dir="ltr"
                            className="py-3 text-right font-mono font-bold text-bronze-600"
                          >
                            {formatPortalSar(ord.unpaidBalanceMinor)}
                          </td>
                          <td className="py-3">{ord.paymentStatusLabelAr}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Filtered Statement Payments List */}
              <div className="space-y-3 rounded-3xl border border-stone-sand bg-white p-4 dark:border-stone-800 dark:bg-stone-900 sm:p-5">
                <h3 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                  سجل الدفعات خلال الفترة ({filteredStatementPayments.length})
                </h3>
                <div className="space-y-2.5">
                  {filteredStatementPayments.map((p) => {
                    const stMeta = PORTAL_PAYMENT_STATUS_META[p.status];
                    return (
                      <div
                        key={p.paymentId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-sand/80 bg-stone-alabaster/70 p-3.5 text-xs dark:border-stone-800 dark:bg-stone-950/60"
                      >
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              dir="ltr"
                              className="font-mono font-bold text-oak-ink dark:text-stone-100"
                            >
                              {p.paymentId}
                            </span>
                            <span className="text-oak-muted">·</span>
                            <span dir="ltr" className="font-mono text-oak-muted">
                              {p.orderCode}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeClass}`}
                            >
                              {stMeta.labelAr}
                            </span>
                          </div>
                          <p className="text-[11px] text-oak-muted dark:text-stone-400">
                            {p.methodLabelAr} · المرجع:{" "}
                            <span dir="ltr" className="font-mono">
                              {p.reference}
                            </span>{" "}
                            · مسجلة: {formatPortalDateAr(p.recordedAt)}
                            {p.confirmedAt
                              ? ` · مؤكدة: ${formatPortalDateAr(p.confirmedAt)}`
                              : ""}
                          </p>
                        </div>
                        <span
                          dir="ltr"
                          className="font-mono text-sm font-bold text-oak-ink dark:text-stone-100"
                        >
                          {formatPortalSar(p.amountMinor)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SUB-TAB 3: PAYMENTS & REGISTER NEW PENDING PAYMENT                  */}
      {/* =================================================================== */}
      {activeSubTab === "payments" ? (
        <div className="space-y-5">
          {!permissions.canRegisterPayment ? (
            <div className="rounded-3xl border border-amber-300 bg-amber-50/80 p-6 text-center dark:border-amber-800 dark:bg-amber-950/30">
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                الدفعات المباشرة غير متاحة لهذا الحساب — السداد يتم عبر الموزع المعتمد.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                    دفعاتي وإيصالات السداد ({payments.length})
                  </h3>
                  <p className="text-xs text-oak-muted dark:text-stone-400">
                    سجّل دفعة جديدة مع إرفاق صورة الإيصال — تبقى بانتظار تأكيد مالية المصنع.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowPaymentForm((v) => !v);
                    setPayFormError(null);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-emerald-industrial px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800"
                >
                  <Plus className="h-4 w-4" />
                  {showPaymentForm ? "إغلاق النموذج" : "تسجيل دفعة"}
                </button>
              </div>

              {/* Register New Payment Form */}
              {showPaymentForm ? (
                <form
                  onSubmit={handleSubmitPayment}
                  className="space-y-4 rounded-3xl border-2 border-emerald-industrial/30 bg-white p-5 shadow-sm dark:border-emerald-800 dark:bg-stone-900"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                      نموذج تسجيل دفعة جديدة (بانتظار تأكيد المصنع)
                    </h4>
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                      لا يخصم الرصيد تلقائياً
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="portal-pay-order"
                        className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                      >
                        رقم الطلب *
                      </label>
                      <select
                        id="portal-pay-order"
                        value={payOrderCode}
                        onChange={(e) => setPayOrderCode(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                      >
                        {payableOrders.map((o) => (
                          <option key={o.orderId} value={o.orderId}>
                            {o.orderId} — متبقي{" "}
                            {formatPortalSar(o.unpaidBalanceMinor ?? 0)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200">
                        الجهة الدافعة
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={linkedAccount.displayName}
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-warm/60 px-3 text-sm text-oak-muted dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-pay-amount"
                        className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                      >
                        المبلغ (ريال سعودي) *
                      </label>
                      <input
                        id="portal-pay-amount"
                        type="number"
                        step="0.01"
                        min="1"
                        dir="ltr"
                        placeholder="e.g. 2500.00"
                        value={payAmountSar}
                        onChange={(e) => setPayAmountSar(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-left font-mono text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-pay-method"
                        className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                      >
                        طريقة الدفع *
                      </label>
                      <select
                        id="portal-pay-method"
                        value={payMethod}
                        onChange={(e) =>
                          setPayMethod(e.target.value as PortalPaymentMethodKey)
                        }
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                      >
                        {Object.entries(PORTAL_PAYMENT_METHOD_META).map(
                          ([key, meta]) => (
                            <option key={key} value={key}>
                              {meta.labelAr}
                              {meta.requiresReceipt ? " (يتطلب إيصالاً)" : ""}
                            </option>
                          )
                        )}
                      </select>
                      <p className="mt-1 text-[11px] text-oak-muted dark:text-stone-400">
                        {PORTAL_PAYMENT_METHOD_META[payMethod].helperAr}
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="portal-pay-ref"
                        className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                      >
                        مرجع التحويل أو الإيصال *
                      </label>
                      <input
                        id="portal-pay-ref"
                        type="text"
                        dir="ltr"
                        placeholder="SNB-2026-XXXXXX"
                        value={payReference}
                        onChange={(e) => setPayReference(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-left font-mono text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-pay-date"
                        className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                      >
                        تاريخ الدفع *
                      </label>
                      <input
                        id="portal-pay-date"
                        type="date"
                        dir="ltr"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-left font-mono text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                      />
                    </div>
                  </div>

                  {/* Receipt File Uploader */}
                  <div className="space-y-2 rounded-2xl border border-dashed border-stone-300 bg-stone-alabaster/70 p-4 dark:border-stone-700 dark:bg-stone-950/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-oak-ink dark:text-stone-100">
                          صورة إيصال التحويل أو السند{" "}
                          {PORTAL_PAYMENT_METHOD_META[payMethod].requiresReceipt
                            ? "(مطلوب)"
                            : "(اختياري)"}
                        </p>
                        <p className="text-[11px] text-oak-muted dark:text-stone-400">
                          JPG أو PNG أو WebP أو PDF — حتى 5 ميجابايت
                        </p>
                      </div>
                      <input
                        ref={receiptInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={handleReceiptFileChange}
                        className="hidden"
                        id="portal-receipt-upload"
                      />
                      <button
                        type="button"
                        onClick={() => receiptInputRef.current?.click()}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3.5 py-2 text-xs font-bold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {payReceiptFile ? "استبدال الملف" : "اختيار صورة الإيصال"}
                      </button>
                    </div>

                    {payReceiptFile ? (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-sand bg-white p-2.5 dark:border-stone-800 dark:bg-stone-900">
                        <div className="flex min-w-0 items-center gap-3">
                          {payReceiptFile.previewDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={payReceiptFile.previewDataUrl}
                              alt="معاينة الإيصال"
                              className="h-12 w-12 rounded-lg border border-stone-sand object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-stone-warm text-xs font-bold text-oak-muted">
                              PDF
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-oak-ink dark:text-stone-100">
                              {payReceiptFile.fileName}
                            </p>
                            <p className="text-[11px] text-oak-muted">
                              {formatBytes(payReceiptFile.sizeBytes)} ·{" "}
                              {payReceiptFile.mimeType}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPayReceiptFile(null)}
                          aria-label="إزالة ملف الإيصال"
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div>
                    <label
                      htmlFor="portal-pay-notes"
                      className="mb-1 block text-xs font-bold text-oak-ink dark:text-stone-200"
                    >
                      ملاحظات اختيارية
                    </label>
                    <input
                      id="portal-pay-notes"
                      type="text"
                      placeholder="مثال: تحويل من حساب المعرض — البنك الأهلي"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm text-oak-ink dark:border-stone-700 dark:bg-stone-950 dark:text-stone-100"
                    />
                  </div>

                  {payFormError ? (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900"
                    >
                      {payFormError}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowPaymentForm(false)}
                      className="min-h-11 rounded-xl border border-stone-sand px-4 py-2 text-xs font-bold text-oak-ink dark:border-stone-700 dark:text-stone-200"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={busyAction === "REGISTER_PAYMENT"}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-industrial px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busyAction === "REGISTER_PAYMENT"
                        ? "جارٍ التسجيل..."
                        : "تأكيد تسجيل الدفعة"}
                    </button>
                  </div>
                </form>
              ) : null}

              {/* Payments List */}
              <div className="space-y-3">
                {payments.map((p) => {
                  const stMeta = PORTAL_PAYMENT_STATUS_META[p.status];
                  return (
                    <div
                      key={p.paymentId}
                      className="space-y-3 rounded-3xl border border-stone-sand bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              dir="ltr"
                              className="font-mono text-sm font-bold text-oak-ink dark:text-stone-100"
                            >
                              {p.paymentId}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}
                            >
                              {stMeta.labelAr}
                            </span>
                          </div>
                          <p className="text-xs text-oak-muted dark:text-stone-400">
                            الطلب:{" "}
                            <button
                              type="button"
                              onClick={() => onOpenOrder(p.orderCode)}
                              dir="ltr"
                              className="font-mono font-bold text-emerald-industrial hover:underline"
                            >
                              {p.orderCode}
                            </button>{" "}
                            · {p.methodLabelAr} · المرجع:{" "}
                            <span dir="ltr" className="font-mono">
                              {p.reference}
                            </span>
                          </p>
                        </div>
                        <span
                          dir="ltr"
                          className="font-mono text-base font-bold text-oak-ink dark:text-stone-100"
                        >
                          {formatPortalSar(p.amountMinor)}
                        </span>
                      </div>

                      {p.status === "REJECTED" && p.rejectionReasonAr ? (
                        <p className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-200">
                          سبب الرفض: {p.rejectionReasonAr}
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-sand/80 pt-2.5 text-[11px] text-oak-muted dark:border-stone-800 dark:text-stone-400">
                        <span>
                          مسجلة: {formatPortalDateTimeAr(p.recordedAt)}
                          {p.confirmedAt
                            ? ` · مؤكدة: ${formatPortalDateAr(p.confirmedAt)}`
                            : ""}
                        </span>
                        <div className="flex flex-wrap items-center gap-2">
                          {p.receiptMetadata?.hasFile ? (
                            <button
                              type="button"
                              onClick={() => setPreviewReceiptPayment(p)}
                              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-1 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              معاينة الإيصال
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => handleExportSinglePaymentJson(p)}
                            className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-stone-sand bg-white px-3 py-1 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                          >
                            <Download className="h-3.5 w-3.5" />
                            تصدير JSON
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SUB-TAB 4: ORDER DRAFTS ("مسوداتي")                                  */}
      {/* =================================================================== */}
      {activeSubTab === "drafts" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                مسوداتي ({drafts.length})
              </h3>
              <p className="text-xs text-oak-muted dark:text-stone-400">
                المسودة ليست طلباً معتمداً ولا تحجز مواد أو تولّد أرقام أبواب.
              </p>
            </div>
          </div>

          {drafts.length === 0 ? (
            <div className="rounded-3xl border border-stone-sand bg-white p-8 text-center text-sm text-oak-muted dark:border-stone-800 dark:bg-stone-900">
              لا توجد مسودات محفوظة حالياً في هذا الحساب.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {drafts.map((draft) => {
                const cfg = draft.configuration;
                const finishMeta =
                  PORTAL_FINISH_VISUAL_PRESETS[cfg.finishCode] ??
                  PORTAL_FINISH_VISUAL_PRESETS.snow_white;
                const isEditing = editingDraftId === draft.draftId;

                return (
                  <div
                    key={draft.draftId}
                    className="flex flex-col justify-between gap-4 rounded-3xl border border-stone-sand bg-white p-4 shadow-xs dark:border-stone-800 dark:bg-stone-900"
                  >
                    <div className="flex items-start gap-3.5">
                      <DoorTemplatePreviewSvg
                        modelCode={cfg.modelCode}
                        finishCode={cfg.finishCode}
                        lockType={cfg.lockType}
                        hasFrame={cfg.frameOption === "with_frame"}
                        className="h-24 w-16"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            dir="ltr"
                            className="font-mono text-xs font-bold text-oak-muted"
                          >
                            {draft.draftId}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              draft.status === "CORRECTION_DRAFT"
                                ? "bg-amber-100 text-amber-900"
                                : "bg-stone-warm text-oak-ink dark:bg-stone-800 dark:text-stone-200"
                            }`}
                          >
                            {draft.status === "CORRECTION_DRAFT"
                              ? "مسودة تصحيح طلب"
                              : "مسودة غير مرسلة"}
                          </span>
                        </div>

                        {isEditing ? (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={editingDraftTitle}
                              onChange={(e) =>
                                setEditingDraftTitle(e.target.value)
                              }
                              aria-label="عنوان المسودة الجديد"
                              className="min-h-9 flex-1 rounded-xl border border-emerald-600 bg-stone-alabaster px-2.5 text-xs font-semibold text-oak-ink dark:bg-stone-950 dark:text-stone-100"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await onAction({
                                  action: "SAVE_DRAFT",
                                  draftId: draft.draftId,
                                  title: editingDraftTitle,
                                  projectHint: draft.projectHint,
                                  configuration: cfg,
                                });
                                if (res.ok) setEditingDraftId(null);
                              }}
                              className="min-h-9 rounded-xl bg-emerald-industrial px-3 text-xs font-bold text-white"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingDraftId(null)}
                              className="min-h-9 rounded-xl border border-stone-sand px-2.5 text-xs text-oak-muted"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <h4 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                            {draft.title}
                          </h4>
                        )}

                        <p className="text-xs text-oak-muted dark:text-stone-400">
                          {PORTAL_MODEL_LABELS_AR[cfg.modelCode]} ·{" "}
                          {finishMeta.nameAr} ·{" "}
                          <span dir="ltr" className="font-mono">
                            {cfg.widthMm}×{cfg.heightMm} mm
                          </span>{" "}
                          · <strong>{cfg.quantity}</strong> باب
                        </p>
                        <p className="text-[11px] text-oak-muted dark:text-stone-400">
                          آخر تعديل: {formatPortalDateTimeAr(draft.updatedAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-stone-sand/80 pt-3 dark:border-stone-800">
                      {permissions.canCreateOrder ? (
                        <button
                          type="button"
                          disabled={busyAction === "PREPARE_CONFIGURATOR_HANDOFF"}
                          onClick={async () => {
                            const res = await onAction({
                              action: "PREPARE_CONFIGURATOR_HANDOFF",
                              sourceType: "DRAFT",
                              draftId: draft.draftId,
                            });
                            const targetUrl = res.meta?.targetUrl as
                              | string
                              | undefined;
                            if (res.ok && targetUrl) {
                              router.push(targetUrl);
                            }
                          }}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-industrial px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                        >
                          استكمال في المصمم
                          <ArrowUpLeft className="h-3.5 w-3.5" />
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => {
                          setEditingDraftId(draft.draftId);
                          setEditingDraftTitle(draft.title);
                        }}
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        إعادة تسمية
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onAction({
                            action: "DUPLICATE_DRAFT",
                            draftId: draft.draftId,
                          })
                        }
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        نسخ
                      </button>

                      <button
                        type="button"
                        onClick={() => handleExportSingleDraftJson(draft)}
                        className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-white px-3 py-2 text-xs font-semibold text-oak-ink hover:bg-stone-warm dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </button>

                      {draft.status !== "CORRECTION_DRAFT" ? (
                        confirmDeleteDraftId === draft.draftId ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onAction({
                                  action: "DELETE_DRAFT",
                                  draftId: draft.draftId,
                                });
                                setConfirmDeleteDraftId(null);
                              }}
                              className="min-h-10 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                            >
                              تأكيد الحذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDraftId(null)}
                              className="min-h-10 rounded-xl border border-stone-sand px-2.5 text-xs"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteDraftId(draft.draftId)}
                            className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            حذف
                          </button>
                        )
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SUB-TAB 5: SAVED DOOR TEMPLATES ("قوالبي المحفوظة" — Live Re-Check!) */}
      {/* =================================================================== */}
      {activeSubTab === "templates" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                قوالب الأبواب المحفوظة ({savedTemplates.length})
              </h3>
              <p className="text-xs text-oak-muted dark:text-stone-400">
                قوالب تكوين أبواب شخصية (مختلفة عن قوالب رسائل واتساب). عند إعادة
                الاستخدام يتحقق النظام آلياً من الكتالوج المنشور ({workspace.catalogVersion})
                والقواعد المنشورة ({workspace.rulesVersion}) وتوفر الألوان.
              </p>
            </div>
            {permissions.canManageTemplates ? (
              <button
                type="button"
                onClick={() => setShowNewTemplateForm((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-2xl bg-emerald-industrial px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
              >
                <Plus className="h-4 w-4" />
                حفظ قالب باب جديد
              </button>
            ) : null}
          </div>

          {showNewTemplateForm ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cfg: PortalDraftConfigDto = {
                  modelCode: newTplModel,
                  finishCode: newTplFinish,
                  widthMm: newTplWidth,
                  heightMm: newTplHeight,
                  wallThicknessMm: 150,
                  quantity: 1,
                  lockType: newTplLock,
                  frameOption: "with_frame",
                  architraveOption: "both_sides",
                  hingeSide: "right",
                  swingDirection: "push",
                };
                const res = await onAction({
                  action: "SAVE_TEMPLATE",
                  title: newTplTitle,
                  configuration: cfg,
                });
                if (res.ok) {
                  setNewTplTitle("");
                  setShowNewTemplateForm(false);
                }
              }}
              className="grid grid-cols-1 gap-3 rounded-3xl border border-emerald-300 bg-white p-4 dark:border-emerald-800 dark:bg-stone-900 sm:grid-cols-3"
            >
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-bold">
                  اسم القالب *
                </label>
                <input
                  type="text"
                  required
                  placeholder="مثال: باب مدخل شقق — بلوط فاتح"
                  value={newTplTitle}
                  onChange={(e) => setNewTplTitle(e.target.value)}
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">الموديل</label>
                <select
                  value={newTplModel}
                  onChange={(e) =>
                    setNewTplModel(e.target.value as DoorModelCode)
                  }
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-xs dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="FLAT">سادة (FLAT)</option>
                  <option value="LINE-H">خطوط أفقية (LINE-H)</option>
                  <option value="GLASS-S">شريحة زجاج (GLASS-S)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">اللون</label>
                <select
                  value={newTplFinish}
                  onChange={(e) =>
                    setNewTplFinish(e.target.value as DoorColorCode)
                  }
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-xs dark:border-stone-700 dark:bg-stone-950"
                >
                  {finishes.map((f) => (
                    <option key={f.finishId} value={f.finishId}>
                      {f.nameAr} ({f.availabilityLabelAr})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">القفل</label>
                <select
                  value={newTplLock}
                  onChange={(e) =>
                    setNewTplLock(
                      e.target.value as "standard" | "privacy" | "special_heavy"
                    )
                  }
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-xs dark:border-stone-700 dark:bg-stone-950"
                >
                  <option value="standard">قفل قياسي</option>
                  <option value="privacy">قفل خصوصية</option>
                  <option value="special_heavy">قفل خدمة شاقة</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  العرض (مم)
                </label>
                <input
                  type="number"
                  dir="ltr"
                  min={600}
                  max={1200}
                  value={newTplWidth}
                  onChange={(e) => setNewTplWidth(Number(e.target.value))}
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold">
                  الارتفاع (مم)
                </label>
                <input
                  type="number"
                  dir="ltr"
                  min={1900}
                  max={2600}
                  value={newTplHeight}
                  onChange={(e) => setNewTplHeight(Number(e.target.value))}
                  className="min-h-10 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
                />
              </div>
              <div className="flex items-end justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewTemplateForm(false)}
                  className="min-h-10 rounded-xl border border-stone-sand px-3 text-xs font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-10 rounded-xl bg-emerald-industrial px-4 text-xs font-bold text-white"
                >
                  حفظ القالب
                </button>
              </div>
            </form>
          ) : null}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {savedTemplates.map((tpl) => {
              const snap = tpl.configurationSnapshot;
              const finishMeta =
                PORTAL_FINISH_VISUAL_PRESETS[snap.finishCode] ??
                PORTAL_FINISH_VISUAL_PRESETS.snow_white;
              const isEditing = editingTemplateId === tpl.templateId;

              return (
                <div
                  key={tpl.templateId}
                  className={`flex flex-col justify-between gap-4 rounded-3xl border bg-white p-4 shadow-xs dark:bg-stone-900 ${
                    tpl.validation.hasBlockers
                      ? "border-rose-300 dark:border-rose-800"
                      : "border-stone-sand dark:border-stone-800"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <DoorTemplatePreviewSvg
                      modelCode={snap.modelCode}
                      finishCode={snap.finishCode}
                      lockType={snap.lockType}
                      hasFrame={snap.frameOption === "with_frame"}
                      className="h-28 w-18"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tpl.validation.hasBlockers ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                            <AlertTriangle className="h-3 w-3" />
                            يتطلب مراجعة خيارات قبل الاستخدام
                          </span>
                        ) : tpl.validation.hasPriceChange ? (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            تحديث تسعير ({tpl.validation.currentCatalogVersion})
                          </span>
                        ) : (
                          <span className="rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                            متوافق مع القواعد الحالية
                          </span>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={editingTemplateTitle}
                            onChange={(e) =>
                              setEditingTemplateTitle(e.target.value)
                            }
                            className="min-h-9 flex-1 rounded-xl border border-emerald-600 bg-stone-alabaster px-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await onAction({
                                action: "SAVE_TEMPLATE",
                                templateId: tpl.templateId,
                                title: editingTemplateTitle,
                                descriptionAr: tpl.descriptionAr,
                                configuration: snap,
                              });
                              if (res.ok) setEditingTemplateId(null);
                            }}
                            className="min-h-9 rounded-xl bg-emerald-industrial px-2.5 text-xs font-bold text-white"
                          >
                            حفظ
                          </button>
                        </div>
                      ) : (
                        <h4 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                          {tpl.title}
                        </h4>
                      )}

                      <p className="text-xs text-oak-muted dark:text-stone-400">
                        {PORTAL_MODEL_LABELS_AR[snap.modelCode]} ·{" "}
                        {finishMeta.nameAr} ·{" "}
                        <span dir="ltr" className="font-mono">
                          {snap.widthMm}×{snap.heightMm} mm
                        </span>
                      </p>
                      <p className="text-[11px] text-oak-muted dark:text-stone-400">
                        {PORTAL_LOCK_LABELS_AR[snap.lockType]} ·{" "}
                        {PORTAL_FRAME_LABELS_AR[snap.frameOption]} ·{" "}
                        {PORTAL_ARCHITRAVE_LABELS_AR[snap.architraveOption]}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                        <span>
                          التسعير الحالي التقديري:{" "}
                          <strong
                            dir="ltr"
                            className="font-mono text-emerald-industrial"
                          >
                            {formatPortalSar(
                              tpl.validation.currentEstimatedUnitPriceMinor
                            )}
                          </strong>
                        </span>
                        {tpl.validation.hasPriceChange &&
                        tpl.validation.historicalUnitPriceMinor ? (
                          <span className="text-oak-muted line-through">
                            <span dir="ltr" className="font-mono">
                              {formatPortalSar(
                                tpl.validation.historicalUnitPriceMinor
                              )}
                            </span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Validation Issues Summary */}
                  {tpl.validation.issues.length > 0 ? (
                    <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                      {tpl.validation.issues.map((issue, idx) => (
                        <p key={`${issue.code}-${idx}`}>• {issue.messageAr}</p>
                      ))}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 border-t border-stone-sand/80 pt-3 dark:border-stone-800">
                    {permissions.canManageDrafts ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReuseTemplate(tpl);
                          setReuseOverrideFinish(
                            tpl.validation.hasBlockers
                              ? (tpl.validation.suggestedAlternativeFinishes[0] ??
                                  null)
                              : snap.finishCode
                          );
                          setReuseQty(1);
                          setReuseError(null);
                        }}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-industrial px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                      >
                        استخدام هذا القالب
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => {
                        setEditingTemplateId(tpl.templateId);
                        setEditingTemplateTitle(tpl.title);
                      }}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      تسمية
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          action: "DUPLICATE_TEMPLATE",
                          templateId: tpl.templateId,
                        })
                      }
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs font-semibold text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      نسخ
                    </button>

                    {!tpl.historicallyUsedInOrder ? (
                      confirmDeleteTemplateId === tpl.templateId ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onAction({
                              action: "DELETE_TEMPLATE",
                              templateId: tpl.templateId,
                            });
                            setConfirmDeleteTemplateId(null);
                          }}
                          className="min-h-10 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white"
                        >
                          تأكيد الحذف
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteTemplateId(tpl.templateId)
                          }
                          className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          حذف
                        </button>
                      )
                    ) : (
                      <span className="text-[10px] text-oak-muted">
                        مرجع تاريخي محمي
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* SUB-TAB 6: SUPPORT TICKETS & COMPLAINTS ("شكاواي وملاحظاتي")         */}
      {/* =================================================================== */}
      {activeSubTab === "support" ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                شكاواي وملاحظاتي ({supportTickets.length})
              </h3>
              <p className="text-xs text-oak-muted dark:text-stone-400">
                قدّم ملاحظة أو شكوى مرتبطة بأحد طلباتك وتابع رد فريق سنديان دون
                التأثير التلقائي على حالة التصنيع.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowTicketForm((v) => !v);
                setTkFormError(null);
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-emerald-industrial px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <MessageSquarePlus className="h-4 w-4" />
              {showTicketForm ? "إغلاق النموذج" : "إضافة ملاحظة أو شكوى"}
            </button>
          </div>

          {/* New Complaint / Note Form */}
          {showTicketForm ? (
            <form
              onSubmit={handleSubmitTicket}
              className="space-y-4 rounded-3xl border-2 border-bronze-400/50 bg-white p-5 shadow-sm dark:border-bronze-700 dark:bg-stone-900"
            >
              <h4 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                تقديم ملاحظة أو شكوى على طلب
              </h4>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="portal-tk-order"
                    className="mb-1 block text-xs font-bold"
                  >
                    الطلب المرتبط (من نطاق حسابك فقط) *
                  </label>
                  <select
                    id="portal-tk-order"
                    value={tkOrderCode}
                    onChange={(e) => setTkOrderCode(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm dark:border-stone-700 dark:bg-stone-950"
                  >
                    {orders.map((o) => (
                      <option key={o.orderId} value={o.orderId}>
                        {o.orderId} — {o.projectName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="portal-tk-category"
                    className="mb-1 block text-xs font-bold"
                  >
                    نوع الرسالة *
                  </label>
                  <select
                    id="portal-tk-category"
                    value={tkCategory}
                    onChange={(e) =>
                      setTkCategory(e.target.value as PortalSupportCategoryKey)
                    }
                    className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm dark:border-stone-700 dark:bg-stone-950"
                  >
                    {Object.entries(PORTAL_SUPPORT_CATEGORIES).map(
                      ([key, meta]) => (
                        <option key={key} value={key}>
                          {meta.labelAr}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="portal-tk-title"
                    className="mb-1 block text-xs font-bold"
                  >
                    العنوان *
                  </label>
                  <input
                    id="portal-tk-title"
                    type="text"
                    placeholder="ملخص مختصر للملاحظة أو الشكوى"
                    value={tkTitle}
                    onChange={(e) => setTkTitle(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="portal-tk-desc"
                    className="mb-1 block text-xs font-bold"
                  >
                    التفاصيل *
                  </label>
                  <textarea
                    id="portal-tk-desc"
                    rows={3}
                    placeholder="اشرح استفسارك أو ملاحظتك بوضوح لمساعدة فريق سنديان على معالجتها بسرعة..."
                    value={tkDescription}
                    onChange={(e) => setTkDescription(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster p-3 text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div>
                  <label
                    htmlFor="portal-tk-phone"
                    className="mb-1 block text-xs font-bold"
                  >
                    رقم التواصل المناسب
                  </label>
                  <input
                    id="portal-tk-phone"
                    type="tel"
                    dir="ltr"
                    value={tkPhone}
                    onChange={(e) => setTkPhone(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-left font-mono text-sm dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>
              </div>

              {/* Multi-Photo Uploader with mobile camera capture */}
              <div className="space-y-2.5 rounded-2xl border border-dashed border-stone-300 bg-stone-alabaster/70 p-4 dark:border-stone-700 dark:bg-stone-950/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-oak-ink dark:text-stone-100">
                      صور توضيحية اختيارية ({tkAttachments.length} /{" "}
                      {MAX_SUPPORT_PHOTOS})
                    </p>
                    <p className="text-[11px] text-oak-muted dark:text-stone-400">
                      تُستخدم لشرح الملاحظة فقط ولا تغيّر مواصفات الباب المعتمدة
                      (JPG/PNG/WebP حتى 5 ميجابايت).
                    </p>
                  </div>
                  <input
                    ref={ticketPhotoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    multiple
                    onChange={handleSupportPhotosChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={tkAttachments.length >= MAX_SUPPORT_PHOTOS}
                    onClick={() => ticketPhotoInputRef.current?.click()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3.5 py-2 text-xs font-bold text-oak-ink hover:bg-stone-warm disabled:opacity-50 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                  >
                    <Camera className="h-4 w-4 text-bronze-500" />
                    إرفاق / التقاط صورة
                  </button>
                </div>

                {tkAttachments.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {tkAttachments.map((att, idx) => (
                      <div
                        key={`${att.fileName}-${idx}`}
                        className="relative overflow-hidden rounded-xl border border-stone-sand bg-white p-1.5 dark:border-stone-800 dark:bg-stone-900"
                      >
                        {att.previewDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={att.previewDataUrl}
                            alt={att.fileName}
                            className="h-20 w-full rounded-lg object-cover"
                          />
                        ) : null}
                        <p className="mt-1 truncate text-[10px] font-semibold">
                          {att.fileName}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setTkAttachments((prev) =>
                              prev.filter((_, i) => i !== idx)
                            )
                          }
                          aria-label={`إزالة الصورة ${att.fileName}`}
                          className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {tkFormError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-900"
                >
                  {tkFormError}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTicketForm(false)}
                  className="min-h-11 rounded-xl border border-stone-sand px-4 text-xs font-bold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyAction === "SUBMIT_SUPPORT_TICKET"}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-industrial px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {busyAction === "SUBMIT_SUPPORT_TICKET"
                    ? "جارٍ التسجيل..."
                    : "إرسال البلاغ التجريبي"}
                </button>
              </div>
            </form>
          ) : null}

          {/* Tickets List + Detail Thread */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              {supportTickets.length === 0 ? (
                <div className="rounded-3xl border border-stone-sand bg-white p-6 text-center text-xs text-oak-muted dark:border-stone-800 dark:bg-stone-900">
                  لا توجد شكاوى أو ملاحظات مسجلة في حسابك حالياً.
                </div>
              ) : (
                supportTickets.map((tk) => {
                  const st = PORTAL_SUPPORT_STATUS_META[tk.status];
                  const selected = tk.ticketId === activeTicket?.ticketId;
                  return (
                    <button
                      key={tk.ticketId}
                      type="button"
                      onClick={() => onSelectTicketId(tk.ticketId)}
                      className={`w-full space-y-2 rounded-2xl border p-4 text-right transition ${
                        selected
                          ? "border-emerald-700 bg-emerald-50/40 shadow-xs dark:border-emerald-600 dark:bg-emerald-950/30"
                          : "border-stone-sand bg-white hover:border-bronze-400 dark:border-stone-800 dark:bg-stone-900"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-xs font-bold text-oak-ink dark:text-stone-100"
                        >
                          {tk.ticketId}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                        >
                          {st.labelAr}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-oak-ink dark:text-stone-100">
                        {tk.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-oak-muted dark:text-stone-400">
                        <span dir="ltr" className="font-mono">
                          {tk.orderCode}
                        </span>
                        <span>·</span>
                        <span>{tk.categoryLabelAr}</span>
                        {tk.attachments.length > 0 ? (
                          <span className="inline-flex items-center gap-0.5">
                            <Paperclip className="h-3 w-3" />
                            {tk.attachments.length}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-[10px] text-oak-muted">
                        أُنشئ: {formatPortalDateTimeAr(tk.createdAt)} · آخر
                        تحديث: {formatPortalDateTimeAr(tk.updatedAt)}
                      </p>
                    </button>
                  );
                })
              )}
            </div>

            {/* Active Ticket Conversation & Timeline */}
            <div className="lg:col-span-7">
              {activeTicket ? (
                <div className="space-y-4 rounded-3xl border border-stone-sand bg-white p-5 dark:border-stone-800 dark:bg-stone-900">
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-sand pb-3 dark:border-stone-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-xs font-bold text-oak-muted"
                        >
                          {activeTicket.ticketId}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            PORTAL_SUPPORT_STATUS_META[activeTicket.status]
                              .badgeClass
                          }`}
                        >
                          {activeTicket.statusLabelAr}
                        </span>
                      </div>
                      <h4 className="mt-1 text-base font-bold text-oak-ink dark:text-stone-100">
                        {activeTicket.title}
                      </h4>
                      <p className="mt-0.5 text-xs text-oak-muted dark:text-stone-400">
                        الطلب:{" "}
                        <button
                          type="button"
                          onClick={() => onOpenOrder(activeTicket.orderCode)}
                          dir="ltr"
                          className="font-mono font-bold text-emerald-industrial hover:underline"
                        >
                          {activeTicket.orderCode}
                        </button>{" "}
                        · {activeTicket.categoryLabelAr} · أُنشئ:{" "}
                        {formatPortalDateTimeAr(activeTicket.createdAt)}
                      </p>
                    </div>
                  </div>

                  {/* Attached photos */}
                  {activeTicket.attachments.length > 0 ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {activeTicket.attachments.map((att) => (
                        <div
                          key={att.attachmentId}
                          className="overflow-hidden rounded-xl border border-stone-sand p-1.5 dark:border-stone-800"
                        >
                          {att.previewDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={att.previewDataUrl}
                              alt={att.fileName}
                              className="h-20 w-full rounded-lg object-cover"
                            />
                          ) : (
                            <div className="flex h-20 items-center justify-center rounded-lg bg-stone-warm text-[11px]">
                              صورة مرفقة
                            </div>
                          )}
                          <p className="mt-1 truncate text-[10px]">
                            {att.fileName}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Chronological Thread (Immutable history!) */}
                  <div className="space-y-3">
                    {activeTicket.messages.map((m) => (
                      <div
                        key={m.messageId}
                        className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                          m.authorType === "FACTORY_SUPPORT"
                            ? "border border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/35"
                            : "border border-stone-sand bg-stone-alabaster dark:border-stone-800 dark:bg-stone-950"
                        }`}
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-oak-ink dark:text-stone-100">
                            {m.authorName}
                          </span>
                          <span className="text-[10px] text-oak-muted">
                            {formatPortalDateTimeAr(m.createdAt)}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-oak-ink dark:text-stone-200">
                          {m.message}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Follow-up Reply Box (User cannot modify staff replies or close status) */}
                  {activeTicket.status !== "CLOSED" ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (replyText.trim().length < 3) return;
                        const res = await onAction({
                          action: "ADD_TICKET_REPLY",
                          ticketId: activeTicket.ticketId,
                          message: replyText.trim(),
                        });
                        if (res.ok) setReplyText("");
                      }}
                      className="flex gap-2 border-t border-stone-sand pt-3 dark:border-stone-800"
                    >
                      <input
                        type="text"
                        placeholder="أضف توضيحاً أو رداً جديداً (يُحفظ دون حذف الرسائل السابقة)..."
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        className="min-h-11 flex-1 rounded-xl border border-stone-sand bg-stone-alabaster px-3 text-xs dark:border-stone-700 dark:bg-stone-950"
                      />
                      <button
                        type="submit"
                        disabled={
                          replyText.trim().length < 3 ||
                          busyAction === "ADD_TICKET_REPLY"
                        }
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-industrial px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Send className="h-3.5 w-3.5" />
                        إرسال
                      </button>
                    </form>
                  ) : null}
                </div>
              ) : (
                <div className="flex min-h-48 items-center justify-center rounded-3xl border border-dashed border-stone-sand bg-white/70 p-6 text-center text-xs text-oak-muted dark:border-stone-800 dark:bg-stone-900/50">
                  اختر بلاغاً من القائمة لعرض تفاصيله والردود المتبادلة معه.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* MODAL: TEMPLATE REUSE LIVE RE-VALIDATION (SCENARIO 8 & SCENARIO 9!)  */}
      {/* =================================================================== */}
      {reuseTemplate ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setReuseTemplate(null)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-t-3xl border border-stone-sand bg-white p-5 pb-24 shadow-2xl dark:border-stone-700 dark:bg-stone-900 sm:rounded-3xl sm:pb-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-oak-ink dark:text-stone-100">
                  إنشاء مسودة جديدة من القالب
                </h3>
                <p className="text-xs text-oak-muted dark:text-stone-400">
                  {reuseTemplate.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReuseTemplate(null)}
                aria-label="إغلاق"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-alabaster dark:bg-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live validation issues */}
            {reuseTemplate.validation.issues.length > 0 ? (
              <div className="space-y-1.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <p className="font-bold">
                  نتيجة التحقق وفق القواعد المنشورة ({workspace.catalogVersion} /{" "}
                  {workspace.rulesVersion}):
                </p>
                {reuseTemplate.validation.issues.map((iss, idx) => (
                  <p key={idx}>• {iss.messageAr}</p>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
                جميع خيارات القالب متوافقة مع الكتالوج المنشور وتوفر الألوان حالياً.
              </div>
            )}

            {/* Alternative Finish Picker when blocked (Scenario 9!) */}
            {reuseTemplate.validation.hasBlockers ? (
              <div className="space-y-2">
                <label className="block text-xs font-bold text-oak-ink dark:text-stone-100">
                  اختر لوناً بديلاً متوفراً ومتوافقاً مع الموديل:
                </label>
                <div className="flex flex-wrap gap-2">
                  {reuseTemplate.validation.suggestedAlternativeFinishes.map(
                    (altCode) => {
                      const preset = PORTAL_FINISH_VISUAL_PRESETS[altCode];
                      const active = reuseOverrideFinish === altCode;
                      return (
                        <button
                          key={altCode}
                          type="button"
                          onClick={() => {
                            setReuseOverrideFinish(altCode);
                            setReuseError(null);
                          }}
                          className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                            active
                              ? "border-emerald-700 bg-emerald-50 text-emerald-950 ring-2 ring-emerald-600/20"
                              : "border-stone-sand bg-white text-oak-ink dark:border-stone-700 dark:bg-stone-800 dark:text-stone-100"
                          }`}
                        >
                          <span
                            className="h-4 w-4 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.baseHex }}
                          />
                          {preset.nameAr}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>
            ) : null}

            <div>
              <label className="mb-1 block text-xs font-bold">
                عدد الأبواب المبدئي في المسودة
              </label>
              <input
                type="number"
                dir="ltr"
                min={1}
                max={200}
                value={reuseQty}
                onChange={(e) => setReuseQty(Math.max(1, Number(e.target.value)))}
                className="min-h-10 w-32 rounded-xl border border-stone-sand bg-stone-alabaster px-3 font-mono text-sm dark:border-stone-700 dark:bg-stone-950"
              />
            </div>

            {reuseError ? (
              <p className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-xs font-semibold text-rose-900">
                {reuseError}
              </p>
            ) : null}

            <p className="text-[11px] text-oak-muted dark:text-stone-400">
              ملاحظة: سيتم إنشاء مسودة تكوين جديدة مع الاحتفاظ بالقالب الأصلي كما
              هو، ولا يُعد القالب موافقة مسبقة على السعر أو التوفر.
            </p>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setReuseTemplate(null)}
                className="min-h-11 rounded-xl border border-stone-sand px-4 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busyAction === "CREATE_DRAFT_FROM_TEMPLATE"}
                onClick={async () => {
                  const res = await onAction({
                    action: "CREATE_DRAFT_FROM_TEMPLATE",
                    templateId: reuseTemplate.templateId,
                    overrideFinishCode:
                      reuseOverrideFinish ??
                      reuseTemplate.configurationSnapshot.finishCode,
                    quantity: reuseQty,
                  });
                  if (!res.ok) {
                    setReuseError(
                      res.messageAr ?? "تعذر إنشاء مسودة من القالب."
                    );
                    return;
                  }
                  setReuseTemplate(null);
                  onChangeSubTab("drafts");
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-industrial px-5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
              >
                إنشاء مسودة تكوين جديدة
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* MODAL: RECEIPT PREVIEW                                               */}
      {/* =================================================================== */}
      {previewReceiptPayment?.receiptMetadata ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewReceiptPayment(null)}
        >
          <div
            className="w-full max-w-lg space-y-3 rounded-3xl border border-stone-sand bg-white p-5 shadow-2xl dark:border-stone-700 dark:bg-stone-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-oak-ink dark:text-stone-100">
                معاينة إيصال الدفعة {previewReceiptPayment.paymentId}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewReceiptPayment(null)}
                aria-label="إغلاق المعاينة"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-alabaster dark:bg-stone-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewReceiptPayment.receiptMetadata.previewDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewReceiptPayment.receiptMetadata.previewDataUrl}
                alt={previewReceiptPayment.receiptMetadata.fileName}
                className="max-h-80 w-full rounded-2xl border border-stone-sand object-contain"
              />
            ) : (
              <div className="rounded-2xl bg-stone-alabaster p-6 text-center text-xs text-oak-muted">
                ملف مستند مرفق:{" "}
                {previewReceiptPayment.receiptMetadata.fileName} (
                {formatBytes(previewReceiptPayment.receiptMetadata.sizeBytes)})
              </div>
            )}
            <p className="text-[11px] text-oak-muted dark:text-stone-400">
              {previewReceiptPayment.receiptMetadata.sessionOnlyNoticeAr}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
