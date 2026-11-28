"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  FileCode2,
  FlaskConical,
  History,
  Info,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Send,
  Settings2,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Wifi,
} from "lucide-react";
import {
  COMMS_EVENT_REGISTRY,
  CORE_WHATSAPP_EVENT_TYPES,
  FAILURE_SCENARIO_OPTIONS,
  PHONE_PREVIEW_WARNING_AR,
  RECIPIENT_TYPE_META,
  REVISION_SUB_EVENT_META,
  SIMULATION_CHANNEL_BADGE_AR,
  TEMPLATE_STATUS_META,
  TEMPLATE_VARIABLE_CATALOG,
} from "@/domain/notifications/config";
import {
  formatHalalaSar,
  resolveTemplateVariablesSafely,
  validateWhatsAppTemplate,
} from "@/domain/notifications/engine";
import type {
  CommsEventType,
  CommsWhatsappTemplateDto,
  RecipientTypeKey,
  ResolvedPreviewResult,
  RevisionSubEventType,
  SampleOrderContextDto,
  SimulationFailureScenarioKey,
  TrackingLinkModeKey,
} from "@/domain/notifications/types";

export interface TemplateEditorFormState {
  templateId: string;
  templateCode: string;
  nameAr: string;
  eventType: CommsEventType;
  revisionSubEvent: RevisionSubEventType | null;
  descriptionAr: string;
  language: "ar" | "en";
  recipientType: RecipientTypeKey;
  internalHeaderAr: string;
  draftBody: string;
}

interface TemplateStudioTabProps {
  templates: CommsWhatsappTemplateDto[];
  sampleOrders: SampleOrderContextDto[];
  selectedTemplateId: string;
  editorForm: TemplateEditorFormState;
  hasUnsavedEditorChanges: boolean;
  selectedOrderCode: string;
  trackingLinkMode: TrackingLinkModeKey;
  failureScenario: SimulationFailureScenarioKey;
  lastServerTestResult: ResolvedPreviewResult | null;
  darkMode: boolean;
  busy: boolean;
  onSelectTemplate: (templateId: string) => void;
  onChangeEditorForm: (updater: (prev: TemplateEditorFormState) => TemplateEditorFormState) => void;
  onChangeSelectedOrderCode: (orderCode: string) => void;
  onChangeTrackingLinkMode: (mode: TrackingLinkModeKey) => void;
  onChangeFailureScenario: (scenario: SimulationFailureScenarioKey) => void;
  onOpenCreateModal: () => void;
  onOpenPolicyDrawer: () => void;
  onOpenVersionHistoryDrawer: () => void;
  onSaveDraft: () => Promise<void>;
  onRestoreActiveToDraft: () => Promise<void>;
  onRunTemplateTest: () => Promise<void>;
  onRequestActivateVersion: () => void;
  onArchiveTemplate: () => Promise<void>;
  onRequestSimulateSend: () => void;
  onCopyText: (text: string, labelAr: string) => void;
}

export function TemplateStudioTab({
  templates,
  sampleOrders,
  selectedTemplateId,
  editorForm,
  hasUnsavedEditorChanges,
  selectedOrderCode,
  trackingLinkMode,
  failureScenario,
  lastServerTestResult,
  darkMode,
  busy,
  onSelectTemplate,
  onChangeEditorForm,
  onChangeSelectedOrderCode,
  onChangeTrackingLinkMode,
  onChangeFailureScenario,
  onOpenCreateModal,
  onOpenPolicyDrawer,
  onOpenVersionHistoryDrawer,
  onSaveDraft,
  onRestoreActiveToDraft,
  onRunTemplateTest,
  onRequestActivateVersion,
  onArchiveTemplate,
  onRequestSimulateSend,
  onCopyText,
}: TemplateStudioTabProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [phoneSize, setPhoneSize] = useState<"standard" | "compact">("standard");
  const [varCategoryFilter, setVarCategoryFilter] = useState<
    "all" | "core" | "correction_revision" | "finance_delivery"
  >("all");
  const [templateEventFilter, setTemplateEventFilter] = useState<string>("ALL");

  const activeTemplate = useMemo(
    () => templates.find((t) => t.templateId === selectedTemplateId) ?? templates[0] ?? null,
    [templates, selectedTemplateId]
  );

  const selectedOrder = useMemo(
    () =>
      sampleOrders.find((o) => o.orderCode === selectedOrderCode) ??
      sampleOrders[0] ??
      null,
    [sampleOrders, selectedOrderCode]
  );

  // Live instant validation of the current editor state
  const liveValidation = useMemo(() => {
    return validateWhatsAppTemplate({
      templateId: editorForm.templateId,
      templateCode: editorForm.templateCode,
      nameAr: editorForm.nameAr,
      eventType: editorForm.eventType,
      revisionSubEvent: editorForm.revisionSubEvent,
      recipientType: editorForm.recipientType,
      body: editorForm.draftBody,
      existingTemplates: templates.map((t) => ({
        templateId: t.templateId,
        templateCode: t.templateCode,
        eventType: t.eventType,
        revisionSubEvent: t.revisionSubEvent,
        recipientType: t.recipientType,
        status: t.status,
      })),
    });
  }, [editorForm, templates]);

  // Live instant safe variable substitution & phone preview
  const livePreview = useMemo<ResolvedPreviewResult | null>(() => {
    if (!selectedOrder) return null;
    return resolveTemplateVariablesSafely({
      body: editorForm.draftBody,
      order: selectedOrder,
      eventType: editorForm.eventType,
      revisionSubEvent: editorForm.revisionSubEvent,
      trackingLinkMode,
    });
  }, [
    editorForm.draftBody,
    editorForm.eventType,
    editorForm.revisionSubEvent,
    selectedOrder,
    trackingLinkMode,
  ]);

  // True cursor-position insertion (Section 16, Scenario 8!)
  const handleInsertVariableAtCursor = (variableKey: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeEditorForm((prev) => ({
        ...prev,
        draftBody: `${prev.draftBody}${prev.draftBody.endsWith(" ") || !prev.draftBody ? "" : " "}${variableKey}`,
      }));
      return;
    }

    const start = el.selectionStart ?? editorForm.draftBody.length;
    const end = el.selectionEnd ?? start;
    const before = editorForm.draftBody.slice(0, start);
    const after = editorForm.draftBody.slice(end);
    const nextText = `${before}${variableKey}${after}`;

    onChangeEditorForm((prev) => ({ ...prev, draftBody: nextText }));

    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        const cursor = start + variableKey.length;
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(cursor, cursor);
      }
    });
  };

  const filteredTemplates = useMemo(() => {
    if (templateEventFilter === "ALL") return templates;
    return templates.filter((t) => t.eventType === templateEventFilter);
  }, [templates, templateEventFilter]);

  const filteredVariables = useMemo(() => {
    return TEMPLATE_VARIABLE_CATALOG.filter((v) => {
      if (varCategoryFilter !== "all" && v.category !== varCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [varCategoryFilter]);

  const activeSimCount = templates.filter(
    (t) => t.status === "ACTIVE_SIMULATION"
  ).length;
  const draftCount = templates.filter(
    (t) => t.status === "DRAFT" || t.isDirtyDraft
  ).length;
  const invalidCount = templates.filter(
    (t) => t.validation.status === "INVALID"
  ).length;

  const cardSurface = darkMode
    ? "bg-[#1B1815] border-[#312B25] text-[#FAF8F5]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const mutedText = darkMode ? "text-[#B5AAA0]" : "text-[#5C534B]";
  const inputStyle = darkMode
    ? "bg-[#14110F] border-[#38312B] text-[#FAF8F5] placeholder:text-[#847A70]"
    : "bg-[#FAF8F5] border-[#DDD2C2] text-[#171412] placeholder:text-[#8A7F73]";

  return (
    <div className="space-y-4">
      {/* Top Studio KPIs + Global Actions */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>عدد القوالب</span>
            <MessageSquare className="h-4 w-4 text-[#0E6B4E]" />
          </div>
          <p className="mt-1.5 font-mono text-2xl font-bold" dir="ltr">
            {templates.length}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            تشمل الأحداث السبعة الأساسية
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              النشطة في المحاكاة
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-[#0E6B4E]"
            dir="ltr"
          >
            {activeSimCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            للمحاكاة المحلية فقط (ليست معتمدة من مزود)
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              مسودات / تعديلات معلقة
            </span>
            <FileCode2 className="h-4 w-4 text-[#B87A3D]" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-[#99612B]"
            dir="ltr"
          >
            {draftCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            حفظ المسودة لا يغيّر النشط تلقائياً
          </p>
        </div>

        <div className={`rounded-xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              قوالب غير صالحة
            </span>
            <AlertOctagon className="h-4 w-4 text-rose-600" />
          </div>
          <p
            className="mt-1.5 font-mono text-2xl font-bold text-rose-600"
            dir="ltr"
          >
            {invalidCount}
          </p>
          <p className={`mt-0.5 text-[11px] ${mutedText}`}>
            يمنع تفعيلها أو محاكاة نجاحها
          </p>
        </div>
      </div>

      {/* Main 3-Column Studio Grid (RTL: Right = Templates, Center = Editor, Left = Phone Preview) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[285px_minmax(0,1fr)_340px]">
        {/* RIGHT COLUMN: Template & 7-Events List */}
        <section className={`flex flex-col rounded-2xl border p-3.5 shadow-xs ${cardSurface}`}>
          <div className="flex items-center justify-between gap-2 border-b border-black/10 pb-3">
            <div>
              <h2 className="text-sm font-bold">قوالب الأحداث</h2>
              <p className={`text-[11px] ${mutedText}`}>
                7 أحداث أساسية + قوالب مخصصة
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#0B573F]"
            >
              <Plus className="h-3.5 w-3.5" />
              إنشاء
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-2">
            <select
              value={templateEventFilter}
              onChange={(e) => setTemplateEventFilter(e.target.value)}
              aria-label="تصفية القوالب حسب الحدث"
              className={`w-full rounded-xl border px-2.5 py-1.5 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
            >
              <option value="ALL">جميع الأحداث ({templates.length})</option>
              {CORE_WHATSAPP_EVENT_TYPES.map((ev) => (
                <option key={ev} value={ev}>
                  {COMMS_EVENT_REGISTRY[ev].shortLabelAr}
                </option>
              ))}
              <option value="payment.ready_unpaid">تذكير سداد (الشاشة 15)</option>
            </select>
          </div>

          <div className="mt-3 max-h-[620px] space-y-2 overflow-y-auto pl-0.5">
            {filteredTemplates.map((tpl) => {
              const selected = tpl.templateId === selectedTemplateId;
              const statusMeta = TEMPLATE_STATUS_META[tpl.status];
              const evMeta = COMMS_EVENT_REGISTRY[tpl.eventType];
              return (
                <button
                  key={tpl.templateId}
                  type="button"
                  onClick={() => onSelectTemplate(tpl.templateId)}
                  className={`w-full rounded-xl border p-3 text-right transition ${
                    selected
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/10 ring-1 ring-[#0E6B4E]/30"
                      : darkMode
                        ? "border-[#2F2923] bg-[#151210] hover:border-[#494038]"
                        : "border-[#E6DDD1] bg-[#FAF8F5] hover:border-[#CBBCA9]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono text-[11px] font-bold" dir="ltr">
                      {tpl.templateCode}
                    </span>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.labelAr}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold leading-snug">
                    {tpl.nameAr}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="rounded bg-black/5 px-1.5 py-0.5 font-semibold">
                      {evMeta?.shortLabelAr ?? tpl.eventType}
                    </span>
                    <span className={mutedText}>
                      {RECIPIENT_TYPE_META[tpl.recipientType]?.labelAr}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px]">
                    <span className="font-mono text-[#99612B]" dir="ltr">
                      {tpl.activeVersionId ?? "مسودة غير مفعّلة"}
                    </span>
                    <div className="flex items-center gap-1">
                      {tpl.isDirtyDraft && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-950">
                          مسودة معدّلة
                        </span>
                      )}
                      {tpl.validation.status === "VALID" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      ) : tpl.validation.status === "NEEDS_REVIEW" ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <AlertOctagon className="h-3.5 w-3.5 text-rose-600" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenPolicyDrawer}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#B87A3D]/50 bg-[#B87A3D]/10 px-3 py-2 text-xs font-semibold text-[#99612B] transition hover:bg-[#B87A3D]/20"
          >
            <Settings2 className="h-3.5 w-3.5" />
            إعداد سياسات الإشعار والأحداث
          </button>
        </section>

        {/* CENTER COLUMN: Template Editor, Variable Catalog, Validation & Test Bench */}
        <section className={`space-y-4 rounded-2xl border p-4 shadow-xs ${cardSurface}`}>
          {/* Editor Header + Dirty Draft Indicator */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/10 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">
                  {activeTemplate?.nameAr ?? "محرر قالب واتساب"}
                </h2>
                {activeTemplate && (
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                      TEMPLATE_STATUS_META[activeTemplate.status].badgeClass
                    }`}
                  >
                    {TEMPLATE_STATUS_META[activeTemplate.status].labelAr}
                  </span>
                )}
                {(hasUnsavedEditorChanges || activeTemplate?.isDirtyDraft) && (
                  <span className="rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-950">
                    {hasUnsavedEditorChanges
                      ? "تغييرات غير محفوظة في المسودة"
                      : "مسودة محفوظة غير مفعّلة بعد"}
                  </span>
                )}
              </div>
              <p className={`mt-1 text-xs ${mutedText}`}>
                الإصدار النشط حالياً:{" "}
                <strong className="font-mono text-[#0E6B4E]" dir="ltr">
                  {activeTemplate?.activeVersionId ?? "لا يوجد إصدار نشط"}
                </strong>{" "}
                • عدد الإصدارات المحفوظة:{" "}
                <strong className="font-mono">
                  {activeTemplate?.versions.length ?? 0}
                </strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onOpenVersionHistoryDrawer}
                className="inline-flex items-center gap-1 rounded-xl border border-[#DDD2C2] px-2.5 py-1.5 text-xs font-semibold hover:bg-black/5"
              >
                <History className="h-3.5 w-3.5" />
                سجل الإصدارات ({activeTemplate?.versions.length ?? 0})
              </button>
              {activeTemplate?.activeVersionId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onRestoreActiveToDraft}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#DDD2C2] px-2.5 py-1.5 text-xs font-semibold hover:bg-black/5 disabled:opacity-45"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  استعادة النشط
                </button>
              )}
              {activeTemplate && activeTemplate.status !== "ARCHIVED" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onArchiveTemplate}
                  className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 disabled:opacity-45"
                >
                  <Archive className="h-3.5 w-3.5" />
                  أرشفة
                </button>
              )}
            </div>
          </div>

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-bold">اسم القالب</label>
              <input
                type="text"
                value={editorForm.nameAr}
                onChange={(e) =>
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    nameAr: e.target.value,
                  }))
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold">رمز القالب</label>
              <input
                type="text"
                dir="ltr"
                value={editorForm.templateCode}
                onChange={(e) =>
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    templateCode: e.target.value.toUpperCase(),
                  }))
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 font-mono text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold">الحدث المرتبط</label>
              <select
                value={editorForm.eventType}
                onChange={(e) => {
                  const nextEv = e.target.value as CommsEventType;
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    eventType: nextEv,
                    revisionSubEvent:
                      nextEv === "revision.updated"
                        ? (prev.revisionSubEvent ?? "revision.approved")
                        : null,
                  }));
                }}
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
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
              <label className="block text-[11px] font-bold">
                نوع المستلم الافتراضي
              </label>
              <select
                value={editorForm.recipientType}
                onChange={(e) =>
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    recipientType: e.target.value as RecipientTypeKey,
                  }))
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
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

            {editorForm.eventType === "revision.updated" && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-indigo-800">
                  الحدث الفرعي للمراجعة الهندسية (إلزامي للتمييز بين المسودة والاعتماد)
                </label>
                <select
                  value={editorForm.revisionSubEvent ?? "revision.approved"}
                  onChange={(e) =>
                    onChangeEditorForm((prev) => ({
                      ...prev,
                      revisionSubEvent: e.target.value as RevisionSubEventType,
                    }))
                  }
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
                >
                  {(
                    Object.keys(REVISION_SUB_EVENT_META) as RevisionSubEventType[]
                  ).map((sub) => (
                    <option key={sub} value={sub}>
                      {REVISION_SUB_EVENT_META[sub].labelAr} —{" "}
                      {REVISION_SUB_EVENT_META[sub].descriptionAr}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold">
                عنوان داخلي (اختياري — لا يُرسل للعميل)
              </label>
              <input
                type="text"
                value={editorForm.internalHeaderAr}
                onChange={(e) =>
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    internalHeaderAr: e.target.value,
                  }))
                }
                placeholder="مثال: إشعار اعتماد الطلب الرسمي"
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold">لغة الرسالة</label>
              <select
                value={editorForm.language}
                onChange={(e) =>
                  onChangeEditorForm((prev) => ({
                    ...prev,
                    language: e.target.value === "en" ? "en" : "ar",
                  }))
                }
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
              >
                <option value="ar">العربية (RTL — افتراضي)</option>
                <option value="en">الإنجليزية (LTR)</option>
              </select>
            </div>
          </div>

          {/* Multi-Line Message Textarea (No HTML / No Script Allowed!) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="wa-template-body-editor"
                className="text-xs font-bold"
              >
                نص رسالة القالب (المسودة الحالية)
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <span className={`font-mono ${mutedText}`} dir="ltr">
                  {editorForm.draftBody.length} chars
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCopyText(editorForm.draftBody, "تم نسخ نص قالب المسودة.")
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DDD2C2] px-2 py-0.5 text-[11px] font-semibold hover:bg-black/5"
                >
                  <Copy className="h-3 w-3" />
                  نسخ النص
                </button>
              </div>
            </div>
            <textarea
              id="wa-template-body-editor"
              ref={textareaRef}
              rows={5}
              value={editorForm.draftBody}
              onChange={(e) =>
                onChangeEditorForm((prev) => ({
                  ...prev,
                  draftBody: e.target.value,
                }))
              }
              placeholder="اكتب نص رسالة واتساب باللغة العربية وأدرج المتغيرات الديناميكية من اللوحة أدناه عند موضع المؤشر..."
              className={`mt-1.5 w-full rounded-xl border p-3 text-sm leading-relaxed outline-none focus:border-[#0E6B4E] focus:ring-2 focus:ring-[#0E6B4E]/15 ${inputStyle}`}
            />
            <p className={`mt-1 text-[11px] ${mutedText}`}>
              يدعم الأسطر الجديدة وعلامات الترقيم والمتغيرات بين أقواس معقوفة{" "}
              <code className="font-mono" dir="ltr">
                {"{رقم_الطلب}"}
              </code>
              . يُمنع إدخال وسوم HTML أو JavaScript.
            </p>
          </div>

          {/* Dynamic Variable Insertion Palette (Section 16 — Cursor Insertion!) */}
          <div
            className={`rounded-xl border p-3 ${
              darkMode
                ? "border-[#312B25] bg-[#14110F]"
                : "border-[#E6DDD1] bg-[#FAF8F5]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E6B4E]">
                <Sparkles className="h-3.5 w-3.5" />
                إدراج متغير ديناميكي عند موضع المؤشر
              </span>
              <div className="flex flex-wrap gap-1">
                {[
                  { key: "all", label: "الكل" },
                  { key: "core", label: "أساسية" },
                  { key: "correction_revision", label: "تصحيح ومراجعات" },
                  { key: "finance_delivery", label: "مالية وتسليم" },
                ].map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() =>
                      setVarCategoryFilter(
                        c.key as
                          | "all"
                          | "core"
                          | "correction_revision"
                          | "finance_delivery"
                      )
                    }
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      varCategoryFilter === c.key
                        ? "bg-[#0E6B4E] text-white"
                        : "bg-black/5 text-[#5C534B]"
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {filteredVariables.map((v) => {
                const supported = v.supportedEvents.includes(editorForm.eventType);
                const required = v.requiredForEvents.includes(editorForm.eventType);
                return (
                  <button
                    key={v.variableKey}
                    type="button"
                    onClick={() => handleInsertVariableAtCursor(v.variableKey)}
                    title={`${v.descriptionAr} | النوع: ${v.dataType} | مثال: ${v.exampleValue}`}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                      required
                        ? "border-[#0E6B4E] bg-[#0E6B4E]/15 text-[#0E6B4E] hover:bg-[#0E6B4E]/25"
                        : supported
                          ? darkMode
                            ? "border-[#3C352E] bg-[#221E1A] text-[#ECE4DC] hover:border-[#0E6B4E]"
                            : "border-[#D8CCBC] bg-white text-[#171412] hover:border-[#0E6B4E]"
                          : "border-dashed border-stone-300 bg-stone-100/70 text-stone-500 hover:border-rose-400"
                    }`}
                  >
                    <span className="font-mono">{v.variableKey}</span>
                    {required && (
                      <span className="rounded bg-[#0E6B4E] px-1 text-[9px] text-white">
                        إلزامي
                      </span>
                    )}
                    {!supported && (
                      <span className="text-[9px] text-rose-600">(غير متاح للحدث)</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Template Validation Engine Panel (Section 25) */}
          <div
            className={`rounded-xl border p-3 text-xs ${
              liveValidation.status === "VALID"
                ? "border-emerald-300 bg-emerald-50/70 text-emerald-950"
                : liveValidation.status === "NEEDS_REVIEW"
                  ? "border-amber-300 bg-amber-50/80 text-amber-950"
                  : "border-rose-300 bg-rose-50 text-rose-950"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold">
                {liveValidation.status === "VALID" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                ) : liveValidation.status === "NEEDS_REVIEW" ? (
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                ) : (
                  <AlertOctagon className="h-4 w-4 text-rose-700" />
                )}
                <span>
                  نتيجة التحقق من القالب:{" "}
                  {liveValidation.status === "VALID"
                    ? "صالح (ضمن قواعد سنديان)"
                    : liveValidation.status === "NEEDS_REVIEW"
                      ? "يحتاج إلى مراجعة"
                      : "غير صالح — يمنع التفعيل أو المحاكاة الناجحة"}
                </span>
              </div>
              <span className="text-[10px] opacity-80">
                المتغيرات المكتشفة: {liveValidation.detectedVariables.length}
              </span>
            </div>

            {liveValidation.issues.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pr-4 text-[11px]">
                {liveValidation.issues.map((issue, idx) => (
                  <li key={`${issue.code}-${idx}`}>{issue.messageAr}</li>
                ))}
              </ul>
            )}
          </div>

          {/* Draft vs Active Version Action Bar */}
          <div className="flex flex-wrap items-center gap-2 border-t border-black/10 pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onSaveDraft}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#171412] bg-[#171412] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#2F2A26] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              حفظ مسودة
            </button>

            <button
              type="button"
              disabled={busy || !liveValidation.isValidForActivation}
              onClick={onRequestActivateVersion}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#0B573F] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              تفعيل نسخة صالحة (إصدار جديد)
            </button>

            <button
              type="button"
              disabled={busy || !selectedOrder}
              onClick={onRunTemplateTest}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E]/40 bg-[#0E6B4E]/10 px-3.5 py-2 text-xs font-semibold text-[#0E6B4E] transition hover:bg-[#0E6B4E]/20 disabled:opacity-45"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              اختبار القالب
            </button>
          </div>

          {/* Sample Order Selector + Tracking Policy + Failure Scenario + Simulate Send */}
          <div
            className={`space-y-3 rounded-2xl border p-3.5 ${
              darkMode
                ? "border-[#352E28] bg-[#14110F]"
                : "border-[#E3D9CB] bg-[#F7F3EC]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[#99612B]">
                بيانات الاختبار ومحاكاة الإرسال التجريبي
              </h3>
              <span className="rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                {SIMULATION_CHANNEL_BADGE_AR}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold">
                  اختر الطلب التجريبي للمعاينة والاختبار
                </label>
                <select
                  value={selectedOrderCode}
                  onChange={(e) => onChangeSelectedOrderCode(e.target.value)}
                  aria-label="اختيار الطلب التجريبي للمعاينة"
                  className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
                >
                  {sampleOrders.map((ord) => (
                    <option key={ord.orderCode} value={ord.orderCode}>
                      {ord.orderCode} — {ord.customerName} ({ord.orderStatusLabelAr} •{" "}
                      {ord.readyDoors}/{ord.totalDoors} جاهز)
                    </option>
                  ))}
                </select>
                {selectedOrder && (
                  <p className={`mt-1 text-[11px] ${mutedText}`}>
                    <Info className="ml-1 inline h-3 w-3 text-[#0E6B4E]" />
                    {selectedOrder.scenarioHintAr}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold">
                  سياسة متغير {"{رابط_التتبع}"}
                </label>
                <select
                  value={trackingLinkMode}
                  onChange={(e) =>
                    onChangeTrackingLinkMode(e.target.value as TrackingLinkModeKey)
                  }
                  className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
                >
                  <option value="NONE">
                    غير مفعل في العرض التجريبي (نص بديل آمن)
                  </option>
                  <option value="SIMULATED_ONLY">
                    رابط محاكاة محلي (غير قابل للإرسال الخارجي)
                  </option>
                  <option value="AUTHORIZED_TEST_LINK">
                    رابط اختبار مصرح به (للطلبات المؤهلة)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold">
                  سيناريو محاكاة الإرسال / الفشل
                </label>
                <select
                  value={failureScenario}
                  onChange={(e) =>
                    onChangeFailureScenario(
                      e.target.value as SimulationFailureScenarioKey
                    )
                  }
                  className={`mt-1 w-full rounded-xl border px-2.5 py-2 text-xs outline-none focus:border-[#0E6B4E] ${inputStyle}`}
                >
                  {FAILURE_SCENARIO_OPTIONS.map((sc) => (
                    <option key={sc.key} value={sc.key}>
                      {sc.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Selected Order Truth Strip */}
            {selectedOrder && (
              <div className="grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                <div className="rounded-lg border border-black/10 bg-white/70 p-2 text-[#171412]">
                  <span className="block text-[10px] text-[#5C534B]">الجاهزية</span>
                  <strong className="font-mono" dir="ltr">
                    {selectedOrder.readyDoors} / {selectedOrder.totalDoors}
                  </strong>
                </div>
                <div className="rounded-lg border border-black/10 bg-white/70 p-2 text-[#171412]">
                  <span className="block text-[10px] text-[#5C534B]">
                    المتبقي المؤكد
                  </span>
                  <strong className="font-mono" dir="ltr">
                    {formatHalalaSar(selectedOrder.unpaidBalanceHalala)}
                  </strong>
                </div>
                <div className="rounded-lg border border-black/10 bg-white/70 p-2 text-[#171412]">
                  <span className="block text-[10px] text-[#5C534B]">المراجعة</span>
                  <strong className="font-mono" dir="ltr">
                    {selectedOrder.revisionCode
                      ? `${selectedOrder.revisionCode} (${selectedOrder.revisionStatusLabelAr})`
                      : "لا توجد"}
                  </strong>
                </div>
                <div className="rounded-lg border border-black/10 bg-white/70 p-2 text-[#171412]">
                  <span className="block text-[10px] text-[#5C534B]">
                    المستلم التجريبي
                  </span>
                  <strong className="truncate block">
                    {selectedOrder.hasRecipientPhone ? "رقم متوفر (مقنّع)" : "لا يوجد رقم!"}
                  </strong>
                </div>
              </div>
            )}

            {/* Order ↔ Event Business Eligibility Banner (Scenarios 19, 20, 21, 22!) */}
            {livePreview && (
              <div
                data-testid="eligibility-banner"
                className={`rounded-xl border p-2.5 text-xs ${
                  livePreview.eligibility.severity === "blocker"
                    ? "border-rose-400 bg-rose-50 text-rose-950"
                    : livePreview.eligibility.severity === "warning"
                      ? "border-amber-400 bg-amber-50 text-amber-950"
                      : "border-emerald-300 bg-emerald-50 text-emerald-950"
                }`}
              >
                <div className="flex items-start gap-2">
                  {livePreview.eligibility.severity === "blocker" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                  ) : livePreview.eligibility.severity === "warning" ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  )}
                  <div>
                    <p className="font-semibold">{livePreview.eligibility.messageAr}</p>
                    {livePreview.eligibility.paymentHoldNoteAr && (
                      <p className="mt-1 text-[11px] font-medium">
                        {livePreview.eligibility.paymentHoldNoteAr}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Server Test Result Box */}
            {lastServerTestResult && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  lastServerTestResult.testStatus === "SUCCESS"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                    : lastServerTestResult.testStatus === "WARNING"
                      ? "border-amber-300 bg-amber-50 text-amber-950"
                      : "border-rose-300 bg-rose-50 text-rose-950"
                }`}
              >
                <div className="font-bold">
                  نتيجة اختبار القالب ({lastServerTestResult.testStatus}):
                </div>
                <p className="mt-1">{lastServerTestResult.summaryMessageAr}</p>
                <p className="mt-1 text-[10px] opacity-80">
                  نجاح الاختبار لا يعني إرسال رسالة ولا يعني موافقة مزود واتساب.
                </p>
              </div>
            )}

            {/* Simulate Send Action Button (Never labeled "إرسال" to real person!) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className={`text-[11px] ${mutedText}`}>
                ينشئ محاولة «وهمي» أو «فشل» في سجل الإرسال دون أي اتصال خارجي
              </span>
              <button
                type="button"
                disabled={
                  busy ||
                  !selectedOrder ||
                  (failureScenario === "NONE" &&
                    (!liveValidation.isValidForActivation ||
                      !livePreview?.canSimulateSuccess))
                }
                onClick={onRequestSimulateSend}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#99612B] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" />
                محاكاة الإرسال
              </button>
            </div>
          </div>
        </section>

        {/* LEFT COLUMN: Realistic Interactive WhatsApp Phone Mockup Preview (Section 19) */}
        <aside className="flex flex-col items-center">
          <div
            className={`w-full max-w-[340px] rounded-2xl border p-3.5 shadow-xs ${cardSurface}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                <Smartphone className="h-4 w-4 text-[#0E6B4E]" />
                معاينة حية (هاتف)
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-black/10 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setPhoneSize("standard")}
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    phoneSize === "standard"
                      ? "bg-[#0E6B4E] text-white"
                      : mutedText
                  }`}
                >
                  قياسي
                </button>
                <button
                  type="button"
                  onClick={() => setPhoneSize("compact")}
                  className={`rounded-md px-2 py-0.5 font-semibold ${
                    phoneSize === "compact"
                      ? "bg-[#0E6B4E] text-white"
                      : mutedText
                  }`}
                >
                  مضغوط
                </button>
              </div>
            </div>

            {/* Verbatim Required Phone Preview Warning */}
            <div className="mt-2.5 rounded-lg border border-amber-400/80 bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-bold text-amber-950">
              {PHONE_PREVIEW_WARNING_AR}
            </div>

            {/* Phone Bezel */}
            <div
              className={`mx-auto mt-3 overflow-hidden rounded-[2rem] border-[6px] border-[#1D1B1A] bg-[#ECE5DD] shadow-lg transition-all ${
                phoneSize === "compact" ? "max-w-[265px]" : "max-w-full"
              }`}
            >
              {/* Status Bar */}
              <div
                dir="ltr"
                className="flex items-center justify-between bg-[#075E54] px-4 py-1.5 text-[10px] font-semibold text-white/90"
              >
                <span className="font-mono">09:41</span>
                <div className="h-3 w-16 rounded-full bg-black/40" />
                <div className="flex items-center gap-1.5">
                  <Wifi className="h-3 w-3" />
                  <span className="font-mono">98%</span>
                </div>
              </div>

              {/* WhatsApp Chat Header */}
              <div className="flex items-center gap-2.5 bg-[#075E54] px-3 pb-2.5 pt-1 text-white">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#B87A3D] font-bold text-white shadow-xs">
                  س
                </div>
                <div className="min-w-0 flex-1 text-right">
                  <div className="truncate text-xs font-bold">سنديان</div>
                  <div className="truncate text-[10px] text-emerald-100/90">
                    مصنع سنديان • محاكاة تجريبية
                  </div>
                </div>
              </div>

              {/* Chat Canvas */}
              <div
                className="relative max-h-[380px] min-h-[260px] overflow-y-auto px-3 py-3"
                style={{
                  backgroundImage:
                    "radial-gradient(rgba(14,107,78,0.08) 1px, transparent 1px)",
                  backgroundSize: "14px 14px",
                }}
              >
                {/* Date Divider */}
                <div className="mb-3 flex justify-center">
                  <span className="rounded-lg bg-white/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#5C534B] shadow-2xs">
                    اليوم • معاينة طلب{" "}
                    <span className="font-mono" dir="ltr">
                      {selectedOrder?.orderCode ?? "—"}
                    </span>
                  </span>
                </div>

                {/* Message Bubble */}
                <div
                  data-testid="whatsapp-phone-preview-bubble"
                  dir={editorForm.language === "en" ? "ltr" : "rtl"}
                  className="ml-auto max-w-[95%] rounded-2xl rounded-tr-xs bg-[#DCF8C6] p-3 text-[#171412] shadow-xs"
                >
                  <div className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">
                    {livePreview ? (
                      livePreview.segments.map((seg, i) => {
                        if (seg.kind === "unknown") {
                          return (
                            <span
                              key={i}
                              className="mx-0.5 inline-block rounded bg-rose-200 px-1 font-mono text-[11px] font-bold text-rose-900 underline decoration-wavy"
                            >
                              {seg.text}
                            </span>
                          );
                        }
                        if (seg.kind === "missing") {
                          return (
                            <span
                              key={i}
                              className="mx-0.5 inline-block rounded bg-amber-200 px-1 text-[11px] font-bold text-amber-950"
                            >
                              {seg.text}
                            </span>
                          );
                        }
                        if (seg.kind === "tracking_demo") {
                          return (
                            <span
                              key={i}
                              className="mx-0.5 inline-block rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-900"
                            >
                              {seg.text}
                            </span>
                          );
                        }
                        if (seg.kind === "resolved") {
                          const isCode =
                            seg.token === "{رقم_الطلب}" ||
                            seg.token === "{رقم_المراجعة}" ||
                            seg.token === "{تاريخ_التسليم}" ||
                            seg.token === "{تاريخ_الجاهزية}";
                          return (
                            <span
                              key={i}
                              dir={isCode ? "ltr" : undefined}
                              className={
                                isCode
                                  ? "inline-block font-mono font-bold text-[#0E6B4E]"
                                  : "font-semibold text-[#0B4F39]"
                              }
                            >
                              {seg.text}
                            </span>
                          );
                        }
                        return <React.Fragment key={i}>{seg.text}</React.Fragment>;
                      })
                    ) : (
                      <span>{editorForm.draftBody}</span>
                    )}
                  </div>

                  {/* Honest Preview Footer (NO blue delivered/read ticks!) */}
                  <div
                    dir="ltr"
                    className="mt-2 flex items-center justify-between border-t border-black/5 pt-1 text-[9.5px] text-[#4E5E54]"
                  >
                    <span>PREVIEW ONLY</span>
                    <span className="font-mono">09:41</span>
                  </div>
                </div>

                {/* Missing Values Warning Inside Preview */}
                {livePreview && livePreview.missingValues.length > 0 && (
                  <div className="mt-3 rounded-xl border border-amber-400 bg-amber-50/95 p-2 text-[10.5px] text-amber-950">
                    {livePreview.missingValues.map((m, idx) => (
                      <div key={idx}>• {m.reasonAr}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* Non-functional Simulated Input Bar */}
              <div className="flex items-center justify-between bg-[#F0F0F0] px-3 py-2 text-[10px] text-[#6B6B6B]">
                <span>معاينة قراءة فقط — لا يوجد اتصال بواتساب</span>
                <span className="font-mono font-bold text-[#075E54]">SIM</span>
              </div>
            </div>

            {/* Recipient Context Caption Below Phone */}
            {selectedOrder && (
              <div
                className={`mt-3 rounded-xl border p-2.5 text-[11px] ${
                  darkMode
                    ? "border-[#312B25] bg-[#14110F]"
                    : "border-[#E6DDD1] bg-[#FAF8F5]"
                }`}
              >
                <div className="flex justify-between gap-2">
                  <span className={mutedText}>نوع المستلم:</span>
                  <strong className="text-left">
                    {RECIPIENT_TYPE_META[editorForm.recipientType].labelAr}
                  </strong>
                </div>
                <div className="mt-1 flex justify-between gap-2">
                  <span className={mutedText}>جهة الاختبار:</span>
                  <strong className="truncate text-left">
                    {editorForm.recipientType === "DISTRIBUTOR" &&
                    selectedOrder.distributorName
                      ? selectedOrder.distributorName
                      : editorForm.recipientType === "SALES_REP"
                        ? selectedOrder.salesRepName
                        : selectedOrder.customerName}
                  </strong>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
