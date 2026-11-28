"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FlaskConical,
  History,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  ShieldAlert,
  Upload,
  X,
} from "lucide-react";
import {
  COMMS_EVENT_REGISTRY,
  CORE_WHATSAPP_EVENT_TYPES,
  DUPLICATE_POLICY_META,
  FAILURE_SCENARIO_OPTIONS,
  RECIPIENT_TYPE_META,
  REVISION_SUB_EVENT_META,
  SIMULATION_CHANNEL_BANNER_AR,
} from "@/domain/notifications/config";
import type {
  CommsAuditEventDto,
  CommsEventType,
  CommsMessageAttemptDto,
  CommsNotificationPolicyDto,
  CommsWhatsappTemplateDto,
  DuplicatePolicyKey,
  RecipientTypeKey,
  RevisionSubEventType,
  SampleOrderContextDto,
  SimulationFailureScenarioKey,
} from "@/domain/notifications/types";
import type { IamRoleKey } from "@/domain/users/types";

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("ar-SA", {
    timeZone: "Asia/Riyadh",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// =============================================================================
// 1. Create New Template Modal
// =============================================================================
export function CreateTemplateModal({
  open,
  darkMode,
  busy,
  onClose,
  onSubmit,
}: {
  open: boolean;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (data: {
    templateCode: string;
    nameAr: string;
    eventType: CommsEventType;
    revisionSubEvent: RevisionSubEventType | null;
    descriptionAr: string;
    recipientType: RecipientTypeKey;
    internalHeaderAr: string;
    draftBody: string;
  }) => Promise<void>;
}) {
  const [templateCode, setTemplateCode] = useState("WA-CUSTOM-01");
  const [nameAr, setNameAr] = useState("");
  const [eventType, setEventType] = useState<CommsEventType>("order.approved");
  const [revisionSubEvent, setRevisionSubEvent] =
    useState<RevisionSubEventType | null>(null);
  const [recipientType, setRecipientType] =
    useState<RecipientTypeKey>("CUSTOMER");
  const [internalHeaderAr, setInternalHeaderAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [draftBody, setDraftBody] = useState(
    "مرحباً {اسم_العميل}، تحديث بشأن طلبكم رقم {رقم_الطلب} لدى {اسم_المصنع}."
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const inputCls = darkMode
    ? "bg-[#14110F] border-[#38312B] text-[#FAF8F5]"
    : "bg-[#FAF8F5] border-[#DDD2C2] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إنشاء قالب واتساب جديد"
    >
      <div className={`max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2">
            <Plus className="h-5 w-5 text-[#0E6B4E]" />
            <h3 className="text-sm font-bold">إنشاء قالب واتساب جديد (مسودة)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="mt-4 space-y-3 text-xs"
          onSubmit={async (e) => {
            e.preventDefault();
            await onSubmit({
              templateCode,
              nameAr,
              eventType,
              revisionSubEvent:
                eventType === "revision.updated"
                  ? (revisionSubEvent ?? "revision.approved")
                  : null,
              descriptionAr,
              recipientType,
              internalHeaderAr,
              draftBody,
            });
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block font-bold">اسم القالب *</label>
              <input
                required
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: إشعار اعتماد للموزع"
                className={`mt-1 w-full rounded-xl border px-3 py-2 outline-none focus:border-[#0E6B4E] ${inputCls}`}
              />
            </div>
            <div>
              <label className="block font-bold">رمز القالب *</label>
              <input
                required
                dir="ltr"
                value={templateCode}
                onChange={(e) => setTemplateCode(e.target.value.toUpperCase())}
                className={`mt-1 w-full rounded-xl border px-3 py-2 font-mono outline-none focus:border-[#0E6B4E] ${inputCls}`}
              />
            </div>
            <div>
              <label className="block font-bold">الحدث المرتبط</label>
              <select
                value={eventType}
                onChange={(e) => {
                  const next = e.target.value as CommsEventType;
                  setEventType(next);
                  setRevisionSubEvent(
                    next === "revision.updated" ? "revision.approved" : null
                  );
                }}
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${inputCls}`}
              >
                {CORE_WHATSAPP_EVENT_TYPES.map((ev) => (
                  <option key={ev} value={ev}>
                    {COMMS_EVENT_REGISTRY[ev].labelAr}
                  </option>
                ))}
                <option value="payment.ready_unpaid">
                  {COMMS_EVENT_REGISTRY["payment.ready_unpaid"].labelAr}
                </option>
              </select>
            </div>
            <div>
              <label className="block font-bold">نوع المستلم</label>
              <select
                value={recipientType}
                onChange={(e) =>
                  setRecipientType(e.target.value as RecipientTypeKey)
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${inputCls}`}
              >
                {(Object.keys(RECIPIENT_TYPE_META) as RecipientTypeKey[]).map(
                  (rk) => (
                    <option key={rk} value={rk}>
                      {RECIPIENT_TYPE_META[rk].labelAr}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {eventType === "revision.updated" && (
            <div>
              <label className="block font-bold">الحدث الفرعي للمراجعة</label>
              <select
                value={revisionSubEvent ?? "revision.approved"}
                onChange={(e) =>
                  setRevisionSubEvent(e.target.value as RevisionSubEventType)
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 ${inputCls}`}
              >
                {(
                  Object.keys(REVISION_SUB_EVENT_META) as RevisionSubEventType[]
                ).map((sub) => (
                  <option key={sub} value={sub}>
                    {REVISION_SUB_EVENT_META[sub].labelAr}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block font-bold">وصف الغرض التشغيلي</label>
            <input
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              placeholder="متى ولماذا يُستخدم هذا القالب؟"
              className={`mt-1 w-full rounded-xl border px-3 py-2 ${inputCls}`}
            />
          </div>

          <div>
            <label className="block font-bold">عنوان داخلي (اختياري)</label>
            <input
              value={internalHeaderAr}
              onChange={(e) => setInternalHeaderAr(e.target.value)}
              className={`mt-1 w-full rounded-xl border px-3 py-2 ${inputCls}`}
            />
          </div>

          <div>
            <label className="block font-bold">نص الرسالة *</label>
            <textarea
              required
              rows={4}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              className={`mt-1 w-full rounded-xl border p-3 leading-relaxed ${inputCls}`}
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-black/10 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#DDD2C2] px-4 py-2 font-semibold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[#0E6B4E] px-4 py-2 font-bold text-white hover:bg-[#0B573F] disabled:opacity-50"
            >
              إنشاء القالب كمسودة
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// =============================================================================
// 2. Activate Version Confirmation Modal
// =============================================================================
export function ActivateVersionModal({
  open,
  template,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  template: CommsWhatsappTemplateDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (changeNoteAr: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  if (!open || !template) return null;

  const nextNum =
    template.versions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد تفعيل إصدار جديد"
    >
      <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#0E6B4E]">
            <CheckCircle2 className="h-5 w-5" />
            <h3 className="text-sm font-bold">
              تفعيل الإصدار الجديد{" "}
              <span className="font-mono" dir="ltr">
                {template.templateCode}-V{nextNum}
              </span>
            </h3>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed opacity-85">
          سيُنشأ إصدار جديد نشط داخل <strong>محاكاة أحداث سنديان</strong>، مع الاحتفاظ
          الكامل بالإصدار السابق ({template.activeVersionId ?? "لا يوجد"}) وجميع الرسائل
          التاريخية دون تغيير. لا يعني هذا التفعيل موافقة مزود WhatsApp Business API.
        </p>

        <div className="mt-3">
          <label className="block text-xs font-bold">ملاحظة الإصدار (اختياري)</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثال: توضيح شرط السداد قبل تسليم الطلبات الجاهزة"
            className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-xs text-[#171412]"
          />
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DDD2C2] px-4 py-2 text-xs font-semibold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await onConfirm(note);
              setNote("");
            }}
            className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B573F] disabled:opacity-50"
          >
            تأكيد التفعيل في المحاكاة
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 3. Simulate Send Confirmation & Duplicate Guard Modal (Sections 28 & 33)
// =============================================================================
export function SimulateSendConfirmModal({
  open,
  template,
  order,
  renderedText,
  failureScenario,
  duplicateAttempt,
  darkMode,
  busy,
  onClose,
  onConfirm,
  onOpenRetryForDuplicate,
}: {
  open: boolean;
  template: CommsWhatsappTemplateDto | null;
  order: SampleOrderContextDto | null;
  renderedText: string;
  failureScenario: SimulationFailureScenarioKey;
  duplicateAttempt: CommsMessageAttemptDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  onOpenRetryForDuplicate: (attempt: CommsMessageAttemptDto) => void;
}) {
  if (!open || !template || !order) return null;

  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const scenarioMeta = FAILURE_SCENARIO_OPTIONS.find(
    (s) => s.key === failureScenario
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد محاكاة الإرسال"
    >
      <div className={`max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2 text-[#99612B]">
            <Send className="h-5 w-5" />
            <h3 className="text-sm font-bold">ملخص وتأكيد محاكاة الإرسال</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-amber-400 bg-amber-50 p-2.5 text-xs font-bold text-amber-950">
          {SIMULATION_CHANNEL_BANNER_AR}
        </div>

        {duplicateAttempt ? (
          <div className="mt-3 space-y-3 rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-950">
            <div className="flex items-center gap-2 font-bold">
              <ShieldAlert className="h-4 w-4 text-rose-700" />
              تم اكتشاف محاولة مطابقة مسبقاً — منع التكرار التلقائي
            </div>
            <p className="leading-relaxed">
              سبق تجهيز محاولة مطابقة لنفس الحدث والمستلم وإصدار القالب:
            </p>
            <div className="rounded-lg border border-rose-200 bg-white p-2.5 text-[#171412]">
              <div className="flex justify-between font-mono text-[11px] font-bold">
                <span>{duplicateAttempt.attemptId}</span>
                <span>{duplicateAttempt.templateVersionId}</span>
              </div>
              <div className="mt-1 text-[11px]">
                الوقت: {formatDateTime(duplicateAttempt.attemptedAt)} • الحالة:{" "}
                <strong>
                  {duplicateAttempt.status === "MOCK_SENT"
                    ? "وهمي"
                    : duplicateAttempt.status === "FAILED"
                      ? "فشل"
                      : "أُرسل (مثال)"}
                </strong>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-900"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={() => onOpenRetryForDuplicate(duplicateAttempt)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#B87A3D] px-3 py-1.5 font-bold text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                إعادة المحاولة التجريبية صراحةً
              </button>
            </div>
          </div>
        ) : (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg border border-black/10 p-2">
                <dt className="text-[10px] opacity-70">الحدث</dt>
                <dd className="font-semibold">
                  {COMMS_EVENT_REGISTRY[template.eventType]?.shortLabelAr}
                </dd>
              </div>
              <div className="rounded-lg border border-black/10 p-2">
                <dt className="text-[10px] opacity-70">رقم الطلب</dt>
                <dd className="font-mono font-bold" dir="ltr">
                  {order.orderCode}
                </dd>
              </div>
              <div className="rounded-lg border border-black/10 p-2">
                <dt className="text-[10px] opacity-70">القالب والإصدار</dt>
                <dd className="font-mono font-bold" dir="ltr">
                  {template.activeVersionId ?? `${template.templateCode}-DRAFT`}
                </dd>
              </div>
              <div className="rounded-lg border border-black/10 p-2">
                <dt className="text-[10px] opacity-70">المستلم التجريبي</dt>
                <dd className="font-semibold">
                  {order.recipientContactLabelAr}
                </dd>
              </div>
              <div className="col-span-2 rounded-lg border border-black/10 p-2">
                <dt className="text-[10px] opacity-70">السيناريو المحدد</dt>
                <dd className="font-semibold">{scenarioMeta?.labelAr}</dd>
              </div>
            </dl>

            <div className="mt-3">
              <span className="text-[11px] font-bold">نص الرسالة النهائي الذي سيُحفظ في السجل:</span>
              <div className="mt-1 whitespace-pre-wrap rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs leading-relaxed text-[#171412]">
                {renderedText}
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#DDD2C2] px-4 py-2 text-xs font-semibold"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onConfirm}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white hover:bg-[#99612B] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                تأكيد محاكاة الإرسال
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// 4. Explicit Retry Simulation Modal (Scenario 18)
// =============================================================================
export function RetryAttemptModal({
  attempt,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  attempt: CommsMessageAttemptDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (data: {
    previousAttemptId: string;
    retryReasonAr: string;
    failureScenario: SimulationFailureScenarioKey;
  }) => Promise<void>;
}) {
  const [reason, setReason] = useState(
    "تحديث رقم المستلم التجريبي والتحقق من جاهزية المزود وإعادة المحاولة"
  );
  const [scenario, setScenario] =
    useState<SimulationFailureScenarioKey>("NONE");

  if (!attempt) return null;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="إعادة المحاولة التجريبية"
    >
      <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2 text-[#99612B]">
            <RefreshCw className="h-5 w-5" />
            <h3 className="text-sm font-bold">إعادة المحاولة التجريبية</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed opacity-85">
          ستُنشأ محاولة جديدة بمعرف مستقل مرتبط بالمحاولة السابقة{" "}
          <strong className="font-mono" dir="ltr">
            {attempt.attemptId}
          </strong>{" "}
          دون حذف أو استبدال المحاولة الفاشلة الأصلية.
        </p>

        <div className="mt-3 space-y-3 text-xs">
          <div>
            <label className="block font-bold">سبب إعادة المحاولة *</label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] p-2.5 text-[#171412]"
            />
          </div>
          <div>
            <label className="block font-bold">نتيجة المحاكاة المتوقعة</label>
            <select
              value={scenario}
              onChange={(e) =>
                setScenario(e.target.value as SimulationFailureScenarioKey)
              }
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-[#171412]"
            >
              {FAILURE_SCENARIO_OPTIONS.map((sc) => (
                <option key={sc.key} value={sc.key}>
                  {sc.labelAr}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#DDD2C2] px-4 py-2 text-xs font-semibold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy || reason.trim().length < 4}
            onClick={() =>
              onConfirm({
                previousAttemptId: attempt.attemptId,
                retryReasonAr: reason,
                failureScenario: scenario,
              })
            }
            className="rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white hover:bg-[#99612B] disabled:opacity-45"
          >
            تنفيذ إعادة المحاولة
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 5. Template Version History & Audit Drawer (Sections 26 & 40)
// =============================================================================
export function TemplateVersionHistoryDrawer({
  open,
  template,
  auditEvents,
  darkMode,
  onClose,
}: {
  open: boolean;
  template: CommsWhatsappTemplateDto | null;
  auditEvents: CommsAuditEventDto[];
  darkMode: boolean;
  onClose: () => void;
}) {
  if (!open || !template) return null;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  const relatedAudit = auditEvents.filter(
    (a) => a.templateCode === template.templateCode || a.entityId === template.templateId
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="سجل إصدارات وتغييرات القالب"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-lg flex-col overflow-y-auto border-r p-5 shadow-2xl ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h3 className="text-sm font-bold">
                سجل الإصدارات والتغييرات —{" "}
                <span className="font-mono" dir="ltr">
                  {template.templateCode}
                </span>
              </h3>
              <p className="text-[11px] opacity-75">
                جميع الإصدارات محفوظة للأبد ولا تؤثر على الرسائل التاريخية السابقة
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <h4 className="text-xs font-bold text-[#0E6B4E]">
            الإصدارات المسجلة ({template.versions.length})
          </h4>
          {template.versions.length === 0 ? (
            <p className="rounded-xl border border-black/10 p-3 text-xs opacity-75">
              لم يُفعّل أي إصدار لهذا القالب بعد (ما زال في حالة مسودة).
            </p>
          ) : (
            template.versions.map((ver) => (
              <div
                key={ver.versionId}
                className={`rounded-xl border p-3 text-xs ${
                  ver.isActive
                    ? "border-[#0E6B4E] bg-[#0E6B4E]/5"
                    : "border-black/10"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold" dir="ltr">
                    {ver.versionId}
                  </span>
                  {ver.isActive ? (
                    <span className="rounded bg-[#0E6B4E] px-2 py-0.5 text-[10px] font-bold text-white">
                      النشط في المحاكاة
                    </span>
                  ) : (
                    <span className="rounded bg-black/10 px-2 py-0.5 text-[10px] font-semibold">
                      إصدار تاريخي محفوظ
                    </span>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap rounded-lg bg-black/[0.03] p-2.5 leading-relaxed">
                  {ver.body}
                </p>
                <div className="mt-2 flex flex-wrap justify-between gap-2 text-[10.5px] opacity-75">
                  <span>بواسطة: {ver.createdBy}</span>
                  <span>{formatDateTime(ver.activatedAt ?? ver.createdAt)}</span>
                </div>
                {ver.changeNoteAr && (
                  <p className="mt-1 text-[10.5px] text-[#99612B]">
                    ملاحظة: {ver.changeNoteAr}
                  </p>
                )}
              </div>
            ))
          )}

          <h4 className="pt-2 text-xs font-bold text-[#99612B]">
            سجل التدقيق للقالب ({relatedAudit.length})
          </h4>
          <div className="space-y-2">
            {relatedAudit.map((ev) => (
              <div
                key={ev.auditId}
                className="rounded-xl border border-black/10 p-2.5 text-[11px]"
              >
                <div className="flex justify-between font-semibold">
                  <span>{ev.actionLabelAr}</span>
                  <span className="opacity-70">{formatDateTime(ev.occurredAt)}</span>
                </div>
                <div className="mt-1 opacity-80">
                  المنفّذ: {ev.actorName}
                  {ev.versionId ? ` • الإصدار: ${ev.versionId}` : ""}
                </div>
                {ev.nextValueAr && (
                  <p className="mt-1 text-[10.5px] opacity-75">{ev.nextValueAr}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 6. Event Notification Policy Drawer (Section 24)
// =============================================================================
export function EventPoliciesDrawer({
  open,
  policies,
  templates,
  darkMode,
  busy,
  onClose,
  onSavePolicy,
}: {
  open: boolean;
  policies: CommsNotificationPolicyDto[];
  templates: CommsWhatsappTemplateDto[];
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onSavePolicy: (policy: {
    eventType: CommsEventType;
    internalEnabled: boolean;
    internalTargetRoles: IamRoleKey[];
    whatsappEnabled: boolean;
    whatsappTemplateId: string | null;
    defaultRecipientType: RecipientTypeKey;
    requireHumanReview: boolean;
    isSensitive: boolean;
    duplicatePolicy: DuplicatePolicyKey;
  }) => Promise<void>;
}) {
  const [selectedEvent, setSelectedEvent] =
    useState<CommsEventType>("order.approved");

  const currentPolicy =
    policies.find((p) => p.eventType === selectedEvent) ?? policies[0] ?? null;

  const [internalEnabled, setInternalEnabled] = useState(true);
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [requireHumanReview, setRequireHumanReview] = useState(false);
  const [isSensitive, setIsSensitive] = useState(false);
  const [recipientType, setRecipientType] =
    useState<RecipientTypeKey>("CUSTOMER");
  const [dupPolicy, setDupPolicy] = useState<DuplicatePolicyKey>("BLOCK_EXACT");
  const [linkedTemplateId, setLinkedTemplateId] = useState<string>("");

  useEffect(() => {
    if (!currentPolicy) return;
    setInternalEnabled(currentPolicy.internalEnabled);
    setWhatsappEnabled(currentPolicy.whatsappEnabled);
    setRequireHumanReview(currentPolicy.requireHumanReview);
    setIsSensitive(currentPolicy.isSensitive);
    setRecipientType(currentPolicy.defaultRecipientType);
    setDupPolicy(currentPolicy.duplicatePolicy);
    setLinkedTemplateId(currentPolicy.whatsappTemplateId ?? "");
  }, [currentPolicy]);

  if (!open) return null;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="إعداد سياسات الإشعار والأحداث"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-lg flex-col overflow-y-auto border-r p-5 shadow-2xl ${surface}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-[#99612B]" />
            <h3 className="text-sm font-bold">سياسات توجيه الإشعارات والأحداث</h3>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="block font-bold">اختر الحدث</label>
            <select
              value={selectedEvent}
              onChange={(e) =>
                setSelectedEvent(e.target.value as CommsEventType)
              }
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-[#171412]"
            >
              {policies.map((p) => (
                <option key={p.eventType} value={p.eventType}>
                  {COMMS_EVENT_REGISTRY[p.eventType]?.labelAr ?? p.eventType}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] opacity-75">
              {COMMS_EVENT_REGISTRY[selectedEvent]?.descriptionAr}
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-black/10 p-3">
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">إنشاء إشعار داخلي للأدوار المستهدفة</span>
              <input
                type="checkbox"
                checked={internalEnabled}
                onChange={(e) => setInternalEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#0E6B4E]"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                تفعيل قالب واتساب في المحاكاة (لا يرسل فعلياً)
              </span>
              <input
                type="checkbox"
                checked={whatsappEnabled}
                onChange={(e) => setWhatsappEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#0E6B4E]"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                يتطلب مراجعة بشرية قبل الإرسال الحقيقي مستقبلاً
              </span>
              <input
                type="checkbox"
                checked={requireHumanReview}
                onChange={(e) => setRequireHumanReview(e.target.checked)}
                className="h-4 w-4 accent-[#0E6B4E]"
              />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-semibold">حدث حساس (تقييد المحتوى الخارجي)</span>
              <input
                type="checkbox"
                checked={isSensitive}
                onChange={(e) => setIsSensitive(e.target.checked)}
                className="h-4 w-4 accent-[#B87A3D]"
              />
            </label>
          </div>

          <div>
            <label className="block font-bold">المستلم الافتراضي للقالب</label>
            <select
              value={recipientType}
              onChange={(e) =>
                setRecipientType(e.target.value as RecipientTypeKey)
              }
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-[#171412]"
            >
              {(Object.keys(RECIPIENT_TYPE_META) as RecipientTypeKey[]).map(
                (rk) => (
                  <option key={rk} value={rk}>
                    {RECIPIENT_TYPE_META[rk].labelAr}
                  </option>
                )
              )}
            </select>
          </div>

          <div>
            <label className="block font-bold">القالب المرتبط</label>
            <select
              value={linkedTemplateId}
              onChange={(e) => setLinkedTemplateId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-[#171412]"
            >
              <option value="">بدون قالب واتساب (إشعار داخلي فقط)</option>
              {templates.map((t) => (
                <option key={t.templateId} value={t.templateId}>
                  {t.templateCode} — {t.nameAr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold">سياسة منع التكرار</label>
            <select
              value={dupPolicy}
              onChange={(e) =>
                setDupPolicy(e.target.value as DuplicatePolicyKey)
              }
              className="mt-1 w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] px-3 py-2 text-[#171412]"
            >
              {(Object.keys(DUPLICATE_POLICY_META) as DuplicatePolicyKey[]).map(
                (dp) => (
                  <option key={dp} value={dp}>
                    {DUPLICATE_POLICY_META[dp].labelAr}
                  </option>
                )
              )}
            </select>
          </div>

          <button
            type="button"
            disabled={busy || !currentPolicy}
            onClick={() =>
              onSavePolicy({
                eventType: selectedEvent,
                internalEnabled,
                internalTargetRoles: currentPolicy?.internalTargetRoles ?? [],
                whatsappEnabled,
                whatsappTemplateId: linkedTemplateId || null,
                defaultRecipientType: recipientType,
                requireHumanReview,
                isSensitive,
                duplicatePolicy: dupPolicy,
              })
            }
            className="w-full rounded-xl bg-[#0E6B4E] px-4 py-2.5 font-bold text-white hover:bg-[#0B573F] disabled:opacity-50"
          >
            حفظ سياسة الحدث
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 7. Unsaved Template Changes Warning Modal (Section 48)
// =============================================================================
export function UnsavedChangesModal({
  open,
  darkMode,
  busy,
  onSaveAndContinue,
  onDiscardAndContinue,
  onCancel,
}: {
  open: boolean;
  darkMode: boolean;
  busy: boolean;
  onSaveAndContinue: () => Promise<void>;
  onDiscardAndContinue: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="تحذير تعديلات غير محفوظة"
    >
      <div className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center gap-2 text-amber-700">
          <AlertTriangle className="h-5 w-5" />
          <h3 className="text-sm font-bold">توجد تعديلات غير محفوظة على المسودة</h3>
        </div>
        <p className="mt-2.5 text-xs leading-relaxed opacity-85">
          لقد أجريت تعديلات على نص أو إعدادات القالب الحالي ولم تحفظها كمسودة بعد. ماذا تود أن
          تفعل قبل الانتقال؟
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2 text-xs">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#DDD2C2] px-3 py-2 font-semibold"
          >
            البقاء في القالب
          </button>
          <button
            type="button"
            onClick={onDiscardAndContinue}
            className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-semibold text-rose-900"
          >
            إلغاء التغييرات
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onSaveAndContinue}
            className="rounded-xl bg-[#0E6B4E] px-3.5 py-2 font-bold text-white"
          >
            حفظ المسودة والمتابعة
          </button>
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// 8. JSON Import & Export Modal (Section 44, Scenario 25)
// =============================================================================
export function CommunicationsJsonIoModal({
  open,
  canImport,
  canFullExport,
  darkMode,
  busy,
  onClose,
  onExport,
  onImport,
}: {
  open: boolean;
  canImport: boolean;
  canFullExport: boolean;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onExport: (
    scope: "FULL" | "TEMPLATES_ONLY" | "USER_NOTIFICATIONS"
  ) => Promise<void>;
  onImport: (rawJson: string) => Promise<void>;
}) {
  const [importText, setImportText] = useState("");
  const [fileError, setFileError] = useState<string | null>(null);

  if (!open) return null;
  const surface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => setFileError("تعذر قراءة ملف JSON المحدد.");
    reader.readAsText(file, "utf-8");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="استيراد وتصدير بيانات JSON"
    >
      <div className={`max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border p-5 shadow-2xl ${surface}`}>
        <div className="flex items-center justify-between border-b border-black/10 pb-3">
          <div className="flex items-center gap-2 text-[#0E6B4E]">
            <FileJson className="h-5 w-5" />
            <h3 className="text-sm font-bold">
              استيراد وتصدير الإشعارات والقوالب (JSON)
            </h3>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Export Section */}
        <div className="mt-4 space-y-2.5">
          <h4 className="text-xs font-bold">التصدير الآمن (أرقام مقنّعة وبدون مفاتيح API)</h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {canFullExport && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onExport("FULL")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#0B573F]"
              >
                <Download className="h-3.5 w-3.5" />
                تصدير الإشعارات والقوالب JSON
              </button>
            )}
            {canFullExport && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onExport("TEMPLATES_ONLY")}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#0E6B4E]/40 px-3 py-2.5 text-xs font-semibold text-[#0E6B4E] hover:bg-[#0E6B4E]/10"
              >
                <Download className="h-3.5 w-3.5" />
                تصدير القوالب والإصدارات فقط
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onExport("USER_NOTIFICATIONS")}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#DDD2C2] px-3 py-2.5 text-xs font-semibold hover:bg-black/5"
            >
              <Download className="h-3.5 w-3.5" />
              تصدير إشعارات المستخدم
            </button>
          </div>
        </div>

        {/* Import Section */}
        {canImport && (
          <div className="mt-5 space-y-2.5 border-t border-black/10 pt-4">
            <h4 className="text-xs font-bold">
              استيراد حزمة JSON (مع كشف التعارض ومنع التكرار وعدم الاستبدال الصامت)
            </h4>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              aria-label="اختيار ملف JSON للاستيراد"
              className="block w-full text-xs"
            />
            {fileError && (
              <p className="text-xs font-semibold text-rose-700">{fileError}</p>
            )}
            <textarea
              rows={5}
              dir="ltr"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='{"schemaVersion": "1.0.0", "templates": [...], ...}'
              className="w-full rounded-xl border border-[#DDD2C2] bg-[#FAF8F5] p-2.5 font-mono text-[11px] text-[#171412]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#DDD2C2] px-4 py-2 text-xs font-semibold"
              >
                إغلاق
              </button>
              <button
                type="button"
                disabled={busy || importText.trim().length < 2}
                onClick={async () => {
                  await onImport(importText);
                  setImportText("");
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white hover:bg-[#99612B] disabled:opacity-45"
              >
                <Upload className="h-3.5 w-3.5" />
                تحقق واستيراد البيانات
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// 9. Compact Demo Tools Bar (?demo=1 or toggleable — Section 45)
// =============================================================================
export function NotificationsDemoToolbar({
  busy,
  darkMode,
  onTriggerDemo,
  onResetDemo,
  onClose,
}: {
  busy: boolean;
  darkMode: boolean;
  onTriggerDemo: (
    kind:
      | "GENERIC_NOTIFICATION"
      | "SIMULATED_APPROVAL"
      | "SIMULATED_CORRECTION"
      | "SIMULATED_READY_ELIGIBLE"
  ) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onClose: () => void;
}) {
  return (
    <div
      className={`rounded-2xl border border-dashed p-3.5 text-xs ${
        darkMode
          ? "border-[#B87A3D]/60 bg-[#221C16] text-[#FAF8F5]"
          : "border-[#B87A3D] bg-[#FFF8EE] text-[#171412]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-[#99612B]">
          <FlaskConical className="h-4 w-4" />
          <span>أدوات العرض التجريبي (لا تغيّر حالات الطلبات أو الإنتاج أو المالية)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-[#99612B] hover:bg-black/5"
          aria-label="إخفاء أدوات العرض"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onTriggerDemo("GENERIC_NOTIFICATION")}
          className="rounded-lg border border-[#B87A3D]/50 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] hover:bg-[#FAF1E4]"
        >
          + إشعار تجريبي
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onTriggerDemo("SIMULATED_APPROVAL")}
          className="rounded-lg border border-[#B87A3D]/50 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] hover:bg-[#FAF1E4]"
        >
          محاكاة حدث اعتماد
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onTriggerDemo("SIMULATED_CORRECTION")}
          className="rounded-lg border border-[#B87A3D]/50 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] hover:bg-[#FAF1E4]"
        >
          محاكاة طلب تصحيح
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onTriggerDemo("SIMULATED_READY_ELIGIBLE")}
          className="rounded-lg border border-[#B87A3D]/50 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#171412] hover:bg-[#FAF1E4]"
        >
          محاكاة جاهزية مستوفية (ORD-2026-0063)
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onResetDemo}
          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-900 hover:bg-rose-100"
        >
          <RotateCcw className="h-3 w-3" />
          إعادة ضبط بيانات العرض
        </button>
      </div>
    </div>
  );
}
