"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  CloudOff,
  Download,
  FlaskConical,
  FolderOpen,
  ListOrdered,
  Plus,
  Printer,
  Redo2,
  Ruler,
  Save,
  Undo2,
  Upload,
  User,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import { SindeanToast } from "@/components/ui";
import {
  CPQ_MODELS,
  DEFAULT_DOOR_CONFIG,
  formatSarFromHalala,
} from "@/domain/cpq/config";
import {
  CPQ_DEMO_SCENARIOS,
  createBlankPaymentInfo,
  createDraftCode,
  createNewLine,
  createTemporaryLineId,
  parseImportedDraftJson,
  type DemoScenarioId,
} from "@/domain/cpq/demo-scenarios";
import { evaluateDraft } from "@/domain/cpq/pricing-bom";
import type { PublishedCatalogRuntimeContext } from "@/domain/cpq/published-catalog-bridge";
import type { PublishedRulesRuntimeContext } from "@/domain/rules-studio/published-rules-bridge";
import type {
  AccordionSectionId,
  AttachmentMeta,
  CanvasHighlightPart,
  CanvasViewMode,
  CpqCustomer,
  CpqDraft,
  CpqOrderLine,
  CpqPaymentInfo,
  CpqRoleContext,
  DoorConfiguration,
  DoorTemplateRecord,
  WizardStep,
} from "@/domain/cpq/types";
import { CPQ_SCHEMA_VERSION } from "@/domain/cpq/types";
import { validateDraftForReview } from "@/domain/cpq/validator";
import { AttachmentsPaymentStep } from "./AttachmentsPaymentStep";
import {
  BulkEntryModal,
  DuplicateWithSizeModal,
  PhotoAnnotationModal,
  PrintSpecSummaryModal,
  ReviewReadinessModal,
  TemplatesModal,
} from "./ConfiguratorModals";
import { CustomerStepPanel } from "./CustomerStepPanel";
import { LiveDoorCanvas } from "./LiveDoorCanvas";
import { OrderLinesSidebar } from "./OrderLinesSidebar";
import { PropertiesAndPricingPanel } from "./PropertiesAndPricingPanel";

interface RecentDraftSummary {
  draftCode: string;
  status: string;
  updatedAt: string;
  customerName: string;
  linesCount: number;
}

interface ConfiguratorClientProps {
  initialCustomers: CpqCustomer[];
  initialTemplates: DoorTemplateRecord[];
  initialDraft: CpqDraft | null;
  initialRecentDrafts?: RecentDraftSummary[];
  initialPublishedCatalog?: PublishedCatalogRuntimeContext | null;
  initialPublishedRules?: PublishedRulesRuntimeContext | null;
  initialRole: CpqRoleContext;
  initialScenario?: string;
  initialStep?: 1 | 2 | 3;
  initialLineId?: string;
}

const LOCAL_DRAFT_STORAGE_KEY = "sindean_cpq_draft_v1";
const LOCAL_TEMPLATES_STORAGE_KEY = "sindean_cpq_templates_v1";
const MAX_HISTORY = 30;

const ROLE_LABELS: Record<
  CpqRoleContext,
  { titleAr: string; hintAr: string }
> = {
  coordinator: {
    titleAr: "منسق الطلبات",
    hintAr: "عرض هندسي كامل • التحقق المتقدم • الإدخال الجماعي وقائمة المواد",
  },
  sales_rep: {
    titleAr: "مندوب المبيعات",
    hintAr: "تجربة ميدانية سريعة • وضع القياس الميداني وصور الفتحات",
  },
  distributor: {
    titleAr: "الموزع المعتمد",
    hintAr: "تكوين بصري سريع للطلبات • تسعير تقديري واضح ومباشر",
  },
};

function buildInitialDraft(
  initialDraft: CpqDraft | null,
  initialCustomers: CpqCustomer[],
  initialRole: CpqRoleContext,
  initialScenario?: string
): CpqDraft {
  if (initialScenario) {
    const found = CPQ_DEMO_SCENARIOS.find((s) => s.id === initialScenario);
    if (found) return found.buildDraft(initialRole);
  }
  if (initialDraft) {
    return { ...initialDraft, roleContext: initialRole };
  }
  return {
    schemaVersion: CPQ_SCHEMA_VERSION,
    draftId: createDraftCode(),
    roleContext: initialRole,
    customer: initialCustomers[0] ?? null,
    lines: [
      createNewLine([], {
        lineId: "LN-01",
        quantity: 2,
        locationNote: "غرفة نوم رئيسية",
        configuration: { ...DEFAULT_DOOR_CONFIG },
      }),
    ],
    attachments: [],
    paymentInfo: createBlankPaymentInfo(),
    notes: "",
    updatedAt: new Date().toISOString(),
  };
}

export function ConfiguratorClient({
  initialCustomers,
  initialTemplates,
  initialDraft,
  initialRecentDrafts = [],
  initialPublishedCatalog = null,
  initialPublishedRules = null,
  initialRole,
  initialScenario,
  initialStep,
  initialLineId,
}: ConfiguratorClientProps) {
  const [publishedCatalog] = useState<PublishedCatalogRuntimeContext | null>(
    initialPublishedCatalog
  );
  const [publishedRules] = useState<PublishedRulesRuntimeContext | null>(
    initialPublishedRules
  );
  const [customers, setCustomers] = useState<CpqCustomer[]>(initialCustomers);
  const [templates, setTemplates] = useState<DoorTemplateRecord[]>(initialTemplates);
  const [recentDrafts, setRecentDrafts] = useState<RecentDraftSummary[]>(initialRecentDrafts);
  const [draftsMenuOpen, setDraftsMenuOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [draft, setDraft] = useState<CpqDraft>(() =>
    buildInitialDraft(initialDraft, initialCustomers, initialRole, initialScenario)
  );
  const [activeLineId, setActiveLineId] = useState<string | null>(() => {
    const d = buildInitialDraft(initialDraft, initialCustomers, initialRole, initialScenario);
    if (initialLineId && d.lines.some((l) => l.lineId === initialLineId)) {
      return initialLineId;
    }
    return d.lines[0]?.lineId ?? null;
  });

  // Wizard & Layout UI State (starts at Step 1 Customer when no customer or explicit initialStep=1)
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [step, setStep] = useState<WizardStep>(
    initialStep ?? (draft.customer ? 2 : 1)
  );
  const [viewMode, setViewMode] = useState<CanvasViewMode>("front");
  const [highlightedPart, setHighlightedPart] = useState<CanvasHighlightPart>("none");
  const [highlightedFieldId, setHighlightedFieldId] = useState<string | null>(null);
  const [fieldMeasurementMode, setFieldMeasurementMode] = useState(false);
  const [compactMobileCanvas, setCompactMobileCanvas] = useState(false);
  const [mobileLinesDrawerOpen, setMobileLinesDrawerOpen] = useState(false);

  // Accordion State
  const [openSections, setOpenSections] = useState<Record<AccordionSectionId, boolean>>({
    dimensions: true,
    model: true,
    color: true,
    swing: false,
    frame: false,
    lock: false,
    quantity: true,
  });

  // Modals State
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [duplicateSizeLine, setDuplicateSizeLine] = useState<CpqOrderLine | null>(null);
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [pendingScenarioId, setPendingScenarioId] = useState<DemoScenarioId | null>(null);

  // Memory-only photo previews (NOT stored in localStorage!)
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});

  // Bounded Undo / Redo History
  const [undoStack, setUndoStack] = useState<CpqDraft[]>([]);
  const [redoStack, setRedoStack] = useState<CpqDraft[]>([]);

  // Autosave State
  const [isDirty, setIsDirty] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved_db" | "saved_local" | "error">("saved_db");
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(() => new Date());
  const [secondsAgo, setSecondsAgo] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const fileImportInputRef = useRef<HTMLInputElement | null>(null);
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstMountRef = useRef(true);

  // Single Source of Truth Evaluation (bound live to Published Catalog & Published Rules when available)
  const draftEval = useMemo(
    () => evaluateDraft(draft, publishedCatalog, publishedRules),
    [draft, publishedCatalog, publishedRules]
  );

  const activeLine = useMemo(() => {
    if (draft.lines.length === 0) return null;
    return draft.lines.find((l) => l.lineId === activeLineId) ?? draft.lines[0] ?? null;
  }, [draft.lines, activeLineId]);

  const activeLineEval = activeLine ? draftEval.lineEvaluations[activeLine.lineId] : null;

  const readiness = useMemo(() => {
    const map: Record<string, (typeof draftEval.lineEvaluations)[string]["messages"]> = {};
    for (const [id, ev] of Object.entries(draftEval.lineEvaluations)) {
      map[id] = ev.messages;
    }
    return validateDraftForReview(draft, map);
  }, [draft, draftEval]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3500);
    return () => clearTimeout(t);
  }, [toastMessage]);

  // Update "saved X seconds ago" counter smoothly
  useEffect(() => {
    const interval = setInterval(() => {
      if (lastSavedAt) {
        setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastSavedAt.getTime()) / 1000)));
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [lastSavedAt]);

  // Safe localStorage writer
  const persistLocalDraft = useCallback((nextDraft: CpqDraft): boolean => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(LOCAL_DRAFT_STORAGE_KEY, JSON.stringify(nextDraft));
        return true;
      }
    } catch {
      // Storage disabled or quota exceeded; do not crash app
    }
    return false;
  }, []);

  // Persist Draft to PostgreSQL API + localStorage backup (even when blocking errors exist!)
  const saveDraftNow = useCallback(
    async (
      targetDraft: CpqDraft,
      status: "DRAFT" | "READY_FOR_REVIEW" = "DRAFT",
      silent = false
    ) => {
      setSaveState("saving");
      const localOk = persistLocalDraft(targetDraft);

      try {
        const res = await fetch("/api/configurator/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ draft: targetDraft, status }),
        });

        if (res.ok) {
          const savedPayload = (await res.json()) as { draft?: CpqDraft };
          // If backend minted a fresh draftCode (e.g. previous draft was already submitted), sync it immediately!
          if (
            savedPayload?.draft?.draftId &&
            savedPayload.draft.draftId !== targetDraft.draftId
          ) {
            const mintedId = savedPayload.draft.draftId;
            setDraft((prev) => {
              const synced = { ...prev, draftId: mintedId };
              persistLocalDraft(synced);
              return synced;
            });
          }
          setSaveState("saved_db");
          setLastSavedAt(new Date());
          setSecondsAgo(0);
          setIsDirty(false);
          if (!silent) showToast("تم حفظ المسودة في قاعدة بيانات سنديان بنجاح.");
          return true;
        }
      } catch {
        // Fallback to local save status when network/API unavailable
      }

      if (localOk) {
        setSaveState("saved_local");
        setLastSavedAt(new Date());
        setSecondsAgo(0);
        setIsDirty(false);
        if (!silent) showToast("تم حفظ المسودة محلياً في المتصفح.");
        return true;
      }

      setSaveState("error");
      if (!silent) showToast("تعذر الحفظ التلقائي — يمكنك تصدير المسودة بصيغة JSON.");
      return false;
    },
    [persistLocalDraft, showToast]
  );

  // Debounced Autosave on Draft Mutations
  useEffect(() => {
    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }
    if (!isDirty) return;

    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = setTimeout(() => {
      void saveDraftNow(draft, "DRAFT", true);
    }, 950);

    return () => {
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    };
  }, [draft, isDirty, saveDraftNow]);

  // Helper to commit a meaningful draft mutation with bounded Undo history
  const mutateDraft = useCallback(
    (updater: (prev: CpqDraft) => CpqDraft, recordHistory = true) => {
      setDraft((prev) => {
        const next = { ...updater(prev), updatedAt: new Date().toISOString() };
        if (recordHistory) {
          setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), prev]);
          setRedoStack([]);
        }
        return next;
      });
      setIsDirty(true);
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prevStack) => {
      if (prevStack.length === 0) return prevStack;
      const previous = prevStack[prevStack.length - 1]!;
      setDraft((current) => {
        setRedoStack((r) => [...r.slice(-(MAX_HISTORY - 1)), current]);
        return previous;
      });
      setActiveLineId((currId) =>
        previous.lines.some((l) => l.lineId === currId)
          ? currId
          : previous.lines[0]?.lineId ?? null
      );
      setIsDirty(true);
      showToast("تم التراجع عن آخر تعديل.");
      return prevStack.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1]!;
      setDraft((current) => {
        setUndoStack((u) => [...u.slice(-(MAX_HISTORY - 1)), current]);
        return next;
      });
      setActiveLineId((currId) =>
        next.lines.some((l) => l.lineId === currId) ? currId : next.lines[0]?.lineId ?? null
      );
      setIsDirty(true);
      showToast("تمت إعادة التعديل.");
      return prevRedo.slice(0, -1);
    });
  }, [showToast]);

  // Global Keyboard Shortcuts Ctrl+Z / Ctrl+Shift+Z (Respecting Native Text Inputs!)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTextControl =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        Boolean(target?.isContentEditable);

      if (isTextControl) return;

      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;

      if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        if (undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        (e.key.toLowerCase() === "z" && e.shiftKey) ||
        e.key.toLowerCase() === "y"
      ) {
        if (redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleUndo, handleRedo, undoStack.length, redoStack.length]);

  // Line Operations
  const handleAddLine = useCallback(
    (preset?: { widthMm: number; heightMm: number }) => {
      const newLineId = createTemporaryLineId(draft.lines);
      const newLine = createNewLine(draft.lines, {
        lineId: newLineId,
        configuration: preset
          ? {
              ...DEFAULT_DOOR_CONFIG,
              openingWidthMm: preset.widthMm,
              openingHeightMm: preset.heightMm,
            }
          : { ...DEFAULT_DOOR_CONFIG },
      });
      mutateDraft((prev) => ({ ...prev, lines: [...prev.lines, newLine] }));
      setActiveLineId(newLineId);
      setStep(2);
      setMobileLinesDrawerOpen(false);
    },
    [draft.lines, mutateDraft]
  );

  const handleDuplicateLine = useCallback(
    (lineId: string) => {
      const source = draft.lines.find((l) => l.lineId === lineId);
      if (!source) return;
      const newId = createTemporaryLineId(draft.lines);
      const copy: CpqOrderLine = {
        ...source,
        lineId: newId,
        configuration: { ...source.configuration },
      };
      mutateDraft((prev) => ({ ...prev, lines: [...prev.lines, copy] }));
      setActiveLineId(newId);
      showToast(`تم نسخ البند ${lineId} إلى البند الجديد ${newId}.`);
    },
    [draft.lines, mutateDraft, showToast]
  );

  const handleDuplicateWithSize = useCallback(
    (source: CpqOrderLine, widthMm: number, heightMm: number, locationNote: string) => {
      const newId = createTemporaryLineId(draft.lines);
      const copy: CpqOrderLine = {
        ...source,
        lineId: newId,
        quantity: 1,
        locationNote,
        configuration: {
          ...source.configuration,
          openingWidthMm: widthMm,
          openingHeightMm: heightMm,
        },
      };
      mutateDraft((prev) => ({ ...prev, lines: [...prev.lines, copy] }));
      setActiveLineId(newId);
      showToast(`تم إنشاء البند ${newId} بالمقاس ${widthMm}×${heightMm} مم.`);
    },
    [draft.lines, mutateDraft, showToast]
  );

  const handleDeleteLine = useCallback(
    (lineId: string) => {
      mutateDraft((prev) => {
        const remaining = prev.lines.filter((l) => l.lineId !== lineId);
        if (activeLineId === lineId) {
          setActiveLineId(remaining[0]?.lineId ?? null);
        }
        return { ...prev, lines: remaining };
      });
      showToast(`تم حذف البند ${lineId} وتحديث الإجماليات.`);
    },
    [activeLineId, mutateDraft, showToast]
  );

  const handleReorderLines = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (toIndex < 0 || toIndex >= draft.lines.length) return;
      mutateDraft((prev) => {
        const next = [...prev.lines];
        const [moved] = next.splice(fromIndex, 1);
        if (moved) next.splice(toIndex, 0, moved);
        return { ...prev, lines: next };
      });
    },
    [draft.lines.length, mutateDraft]
  );

  const handleUpdateActiveConfig = useCallback(
    (patch: Partial<DoorConfiguration>) => {
      if (!activeLine) return;
      mutateDraft((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          l.lineId === activeLine.lineId
            ? { ...l, configuration: { ...l.configuration, ...patch } }
            : l
        ),
      }));
    },
    [activeLine, mutateDraft]
  );

  const handleUpdateActiveMeta = useCallback(
    (patch: { quantity?: number; locationNote?: string; notes?: string }) => {
      if (!activeLine) return;
      mutateDraft((prev) => ({
        ...prev,
        lines: prev.lines.map((l) =>
          l.lineId === activeLine.lineId ? { ...l, ...patch } : l
        ),
      }));
    },
    [activeLine, mutateDraft]
  );

  // Jump to Field from Unified Validation Panel
  const handleJumpToField = useCallback(
    (section: AccordionSectionId, fieldId: string) => {
      setFieldMeasurementMode(false);
      setOpenSections((prev) => ({ ...prev, [section]: true }));
      setHighlightedFieldId(fieldId);
      setTimeout(() => {
        const el = document.getElementById(fieldId);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus({ preventScroll: true });
        }
      }, 60);
      setTimeout(() => {
        setHighlightedFieldId((curr) => (curr === fieldId ? null : curr));
      }, 2400);
    },
    []
  );

  // Customer Creation API
  const handleCreateCustomer = useCallback(
    async (input: {
      name: string;
      mobile: string;
      city: string;
      address: string;
      segment: "contractor" | "distributor" | "homeowner";
    }): Promise<CpqCustomer> => {
      const res = await fetch("/api/configurator/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as { customer?: CpqCustomer; error?: string };
      if (!res.ok || !data.customer) {
        throw new Error(data.error ?? "تعذر إضافة العميل.");
      }
      setCustomers((prev) => [data.customer!, ...prev]);
      return data.customer;
    },
    []
  );

  // Templates API + localStorage backup
  const syncTemplatesLocal = (next: DoorTemplateRecord[]) => {
    try {
      window.localStorage.setItem(LOCAL_TEMPLATES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures
    }
  };

  const handleSaveTemplate = async (name: string, configuration: DoorConfiguration) => {
    try {
      const res = await fetch("/api/configurator/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: `${configuration.openingWidthMm}×${configuration.openingHeightMm} مم • ${CPQ_MODELS[configuration.model].nameAr}`,
          configuration,
        }),
      });
      const data = (await res.json()) as { template?: DoorTemplateRecord };
      if (res.ok && data.template) {
        setTemplates((prev) => {
          const next = [data.template!, ...prev];
          syncTemplatesLocal(next);
          return next;
        });
        showToast(`تم حفظ القالب «${name}».`);
        return;
      }
    } catch {
      // Fallback to in-memory/local template
    }
    const localTpl: DoorTemplateRecord = {
      id: `tpl-local-${Date.now()}`,
      name,
      configuration: { ...configuration },
      isDefault: false,
    };
    setTemplates((prev) => {
      const next = [localTpl, ...prev];
      syncTemplatesLocal(next);
      return next;
    });
    showToast(`تم حفظ القالب «${name}» محلياً.`);
  };

  const handleRenameTemplate = async (id: string, name: string) => {
    setTemplates((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, name } : t));
      syncTemplatesLocal(next);
      return next;
    });
    try {
      await fetch("/api/configurator/templates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name }),
      });
    } catch {
      // Already updated in session state
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setTemplates((prev) => {
      const next = prev.filter((t) => t.id !== id);
      syncTemplatesLocal(next);
      return next;
    });
    try {
      await fetch(`/api/configurator/templates?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    } catch {
      // Already removed in session state
    }
  };

  // Demo Scenario Loading (with unsaved-change confirmation)
  const applyScenarioNow = (scenarioId: DemoScenarioId) => {
    const found = CPQ_DEMO_SCENARIOS.find((s) => s.id === scenarioId);
    if (!found) return;
    const nextDraft = found.buildDraft(draft.roleContext);
    setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), draft]);
    setRedoStack([]);
    setDraft(nextDraft);
    setActiveLineId(nextDraft.lines[0]?.lineId ?? null);
    setStep(2);
    setFieldMeasurementMode(false);
    setDemoMenuOpen(false);
    setPendingScenarioId(null);
    setIsDirty(true);
    showToast(`تم تحميل ${found.badgeAr}: ${found.titleAr}`);
  };

  const requestScenarioLoad = (scenarioId: DemoScenarioId) => {
    if (isDirty || undoStack.length > 0) {
      setPendingScenarioId(scenarioId);
    } else {
      applyScenarioNow(scenarioId);
    }
  };

  // Export & Import Draft JSON
  const handleExportJson = () => {
    const exportObj: CpqDraft = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(exportObj, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-${draft.draftId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`تم تصدير المسودة ${draft.draftId} بصيغة JSON.`);
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      const result = parseImportedDraftJson(text);
      if (!result.ok) {
        showToast(result.errorAr);
        return;
      }
      setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), draft]);
      setRedoStack([]);
      setDraft(result.draft);
      setActiveLineId(result.draft.lines[0]?.lineId ?? null);
      setIsDirty(true);
      showToast(`تم استيراد المسودة ${result.draft.draftId} بنجاح (${result.draft.lines.length} بند).`);
    };
    reader.readAsText(file);
  };

  // Load any saved draft from PostgreSQL
  const handleLoadSavedDraft = async (draftCode: string) => {
    try {
      const res = await fetch(
        `/api/configurator/drafts?draft=${encodeURIComponent(draftCode)}`
      );
      const data = (await res.json()) as {
        activeDraft?: CpqDraft | null;
        recentDrafts?: RecentDraftSummary[];
      };
      if (res.ok && data.activeDraft) {
        setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), draft]);
        setRedoStack([]);
        setDraft(data.activeDraft);
        setActiveLineId(data.activeDraft.lines[0]?.lineId ?? null);
        if (data.recentDrafts) setRecentDrafts(data.recentDrafts);
        setDraftsMenuOpen(false);
        setIsDirty(false);
        setSaveState("saved_db");
        showToast(`تم فتح المسودة ${data.activeDraft.draftId} من قاعدة البيانات.`);
      }
    } catch {
      showToast("تعذر تحميل المسودة المحددة.");
    }
  };

  const handleStartFreshDraft = () => {
    const fresh: CpqDraft = {
      schemaVersion: CPQ_SCHEMA_VERSION,
      draftId: createDraftCode(),
      roleContext: draft.roleContext,
      customer: null,
      lines: [
        createNewLine([], {
          lineId: "LN-01",
          quantity: 1,
          locationNote: "",
          configuration: { ...DEFAULT_DOOR_CONFIG },
        }),
      ],
      attachments: [],
      paymentInfo: createBlankPaymentInfo(),
      notes: "",
      updatedAt: new Date().toISOString(),
    };
    setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), draft]);
    setRedoStack([]);
    setDraft(fresh);
    setActiveLineId("LN-01");
    setDraftsMenuOpen(false);
    setStep(1);
    setIsDirty(true);
    showToast(`تم إنشاء طلب جديد (${fresh.draftId}) — اختر العميل للبدء.`);
  };

  // Proceed to Step 4 Review Check
  const handleProceedToReview = async () => {
    await saveDraftNow(
      draft,
      readiness.canProceedToReview ? "READY_FOR_REVIEW" : "DRAFT",
      true
    );
    setReviewModalOpen(true);
  };

  const wizardSteps: Array<{
    num: WizardStep;
    labelAr: string;
    completed: boolean;
    needsAttention: boolean;
  }> = [
    {
      num: 1,
      labelAr: "العميل",
      completed: Boolean(draft.customer?.name),
      needsAttention: !draft.customer?.name,
    },
    {
      num: 2,
      labelAr: "الأبواب",
      completed: draft.lines.length > 0 && draftEval.totalBlockingCount === 0,
      needsAttention: draft.lines.length === 0 || draftEval.totalBlockingCount > 0,
    },
    {
      num: 3,
      labelAr: "المرفقات والدفعة",
      completed: step > 3 || draft.attachments.length > 0 || Boolean(draft.notes.trim()),
      needsAttention:
        draft.paymentInfo.hasPreliminaryDeposit &&
        (!draft.paymentInfo.depositAmountSar || draft.paymentInfo.depositAmountSar <= 0),
    },
    {
      num: 4,
      labelAr: "المراجعة والإرسال",
      completed: false,
      needsAttention: !readiness.canProceedToReview,
    },
  ];

  return (
    <SindeanAppShell
      activeNavId="cpq"
      desktopSidebarBreakpoint="2xl"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        { label: "الطلبات", href: "/orders" },
        { label: "تصميم وتكوين الأبواب" },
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
        ariaLabel: "تبديل سياق الدور الوظيفي",
        onChange: (next) =>
          mutateDraft(
            (prev) => ({
              ...prev,
              roleContext: next as CpqRoleContext,
            }),
            false
          ),
        options: [
          {
            value: "coordinator",
            labelAr: "الدور: منسق الطلبات",
            shortLabelAr: "منسق الطلبات",
            descriptionAr: ROLE_LABELS.coordinator.hintAr,
          },
          {
            value: "sales_rep",
            labelAr: "الدور: مندوب المبيعات",
            shortLabelAr: "مندوب المبيعات",
            descriptionAr: ROLE_LABELS.sales_rep.hintAr,
          },
          {
            value: "distributor",
            labelAr: "الدور: الموزع المعتمد",
            shortLabelAr: "الموزع المعتمد",
            descriptionAr: ROLE_LABELS.distributor.hintAr,
          },
        ],
      }}
      headerActions={
        <button
          type="button"
          data-testid="save-draft-btn"
          onClick={() => void saveDraftNow(draft, "DRAFT", false)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0B5A41] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          <span>حفظ المسودة</span>
        </button>
      }
      mainClassName="pb-24 lg:pb-8"
      afterMainSlot={
        <SindeanToast
          message={toastMessage}
          tone="info"
          testId="cpq-toast"
          onClose={() => setToastMessage(null)}
        />
      }
    >
      {/* MAIN WORKSPACE CONTENT */}
      <main className="sindean-cpq-workspace mx-auto w-full max-w-[1600px] flex-1 space-y-4 px-3 py-4 sm:px-5">
        {/* UNIFIED STUDIO HEADER + 4-STEP WIZARD BAR */}
        <section className="rounded-2xl border border-[#E3D9CB] bg-white p-3.5 shadow-2xs transition-colors sm:p-4 dark:border-[#2F2924] dark:bg-[#1B1815]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            {/* Studio Title + Draft Switcher + Published Bridges */}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg font-extrabold tracking-tight text-[#171412] sm:text-xl dark:text-white">
                  معالج تكوين وتصميم أبواب WPC
                </h1>

                {/* Drafts Switcher Dropdown */}
                <div className="relative flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraftsMenuOpen((o) => !o)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2 py-0.5 font-mono text-[10.5px] font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                  >
                    <FolderOpen className="h-3 w-3 text-[#B87A3D]" />
                    <span dir="ltr">{draft.draftId}</span>
                    <ChevronDown className="h-3 w-3 opacity-60" />
                  </button>

                  <button
                    type="button"
                    data-testid="header-new-order-btn"
                    onClick={handleStartFreshDraft}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#B87A3D]/45 bg-[#B87A3D]/12 px-2.5 py-0.5 text-[10.5px] font-extrabold text-[#8F5924] transition hover:bg-[#B87A3D] hover:text-white dark:text-[#F5D6B0] cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>طلب جديد</span>
                  </button>

                  {publishedCatalog && (
                    <Link
                      href="/catalog-studio"
                      data-testid="configurator-catalog-version-badge"
                      title="الإصدار المنشور المعتمد من استوديو الكتالوج للتسعير والتوافق"
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-700/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                    >
                      <span>الكتالوج المنشور:</span>
                      <span dir="ltr" className="font-mono font-black">
                        {publishedCatalog.catalogVersion}
                      </span>
                    </Link>
                  )}

                  {publishedRules && (
                    <Link
                      href="/rules"
                      data-testid="configurator-rules-version-badge"
                      title="إصدار قواعد التحقق والتوافق المنشور من الشاشة 17"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D19A5E]/50 bg-[#FAF6F0] px-2 py-0.5 text-[10.5px] font-bold text-[#8F5924] transition hover:bg-[#B87A3D]/20 dark:border-[#B87A3D]/45 dark:bg-[#241E18] dark:text-[#F5D6B0]"
                    >
                      <span>القواعد المنشورة:</span>
                      <span dir="ltr" className="font-mono font-black">
                        {publishedRules.rulesVersion}
                      </span>
                    </Link>
                  )}

                  {draftsMenuOpen && (
                    <div className="absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white text-[#161311] shadow-2xl dark:border-[#352E28] dark:bg-[#1B1815] dark:text-stone-100">
                      <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#FAF8F4] px-3.5 py-2.5 dark:border-[#2F2924] dark:bg-[#14110E]">
                        <span className="text-xs font-black">المسودات المحفوظة في النظام</span>
                        <button
                          type="button"
                          onClick={handleStartFreshDraft}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-2 py-1 text-[10.5px] font-bold text-white hover:bg-[#0A553E] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                          <span>مسودة جديدة</span>
                        </button>
                      </div>
                      <div className="max-h-60 divide-y divide-[#F2ECE2] overflow-y-auto dark:divide-[#2A241F]">
                        {recentDrafts.length === 0 ? (
                          <div className="p-3.5 text-center text-[11px] text-[#7A6E62] dark:text-stone-400">
                            لا توجد مسودات سابقة محفوظة بعد.
                          </div>
                        ) : (
                          recentDrafts.map((rd) => (
                            <button
                              key={rd.draftCode}
                              type="button"
                              onClick={() => void handleLoadSavedDraft(rd.draftCode)}
                              className={`block w-full px-3.5 py-2.5 text-right transition hover:bg-[#FAF8F4] dark:hover:bg-[#221E1B] cursor-pointer ${
                                rd.draftCode === draft.draftId ? "bg-[#FBF7F0] dark:bg-[#26201B]" : ""
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span dir="ltr" className="font-mono text-xs font-extrabold">
                                  {rd.draftCode}
                                </span>
                                <span className="rounded-md bg-[#F3EFE8] px-1.5 py-0.5 text-[10px] font-bold text-[#574D43] dark:bg-stone-800 dark:text-stone-300">
                                  {rd.linesCount} بند
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[#6E6256] dark:text-stone-400">
                                {rd.customerName}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <p className="text-[11.5px] text-[#5C534B] dark:text-stone-400">
                {ROLE_LABELS[draft.roleContext].titleAr} — {ROLE_LABELS[draft.roleContext].hintAr}
              </p>
            </div>

            {/* Studio Operational Controls */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Field Measurement Mode Toggle */}
              <button
                type="button"
                data-testid="toggle-field-mode"
                onClick={() => {
                  setStep(2);
                  setFieldMeasurementMode((v) => {
                    const next = !v;
                    if (next) setCompactMobileCanvas(true);
                    return next;
                  });
                }}
                className={`inline-flex h-8.5 items-center gap-1.5 rounded-xl border px-2.5 text-[11.5px] font-extrabold transition cursor-pointer ${
                  fieldMeasurementMode
                    ? "border-[#0E6B4E] bg-[#0E6B4E] text-white shadow-xs"
                    : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#0E6B4E] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
                }`}
              >
                <Ruler className="h-3.5 w-3.5 text-[#10B981]" />
                <span>وضع القياس الميداني</span>
              </button>

              {/* Undo / Redo */}
              <div className="inline-flex items-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] dark:border-[#352E28] dark:bg-[#221E1B]">
                <button
                  type="button"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  title="تراجع (Ctrl+Z)"
                  aria-label="تراجع"
                  className="inline-flex h-8.5 w-8 items-center justify-center text-[#171412] hover:bg-black/5 disabled:opacity-30 dark:text-stone-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  title="إعادة (Ctrl+Shift+Z)"
                  aria-label="إعادة"
                  className="inline-flex h-8.5 w-8 items-center justify-center border-r border-[#E3D9CB] text-[#171412] hover:bg-black/5 disabled:opacity-30 dark:border-[#352E28] dark:text-stone-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 5 Mandatory Demo Scenarios Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  data-testid="demo-scenarios-trigger"
                  onClick={() => setDemoMenuOpen((o) => !o)}
                  className="inline-flex h-8.5 items-center gap-1 rounded-xl border border-[#B87A3D]/45 bg-[#B87A3D]/10 px-2.5 text-[11.5px] font-extrabold text-[#8F5924] transition hover:bg-[#B87A3D]/20 dark:text-[#F2D19F] cursor-pointer"
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  <span>سيناريوهات العرض</span>
                </button>

                {demoMenuOpen && (
                  <div
                    data-testid="demo-scenarios-menu"
                    className="absolute left-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-[#E5DDD0] bg-white text-[#161311] shadow-2xl dark:border-[#352E28] dark:bg-[#1B1815] dark:text-stone-100"
                  >
                    <div className="flex items-center justify-between border-b border-[#EFE9DF] bg-[#FAF8F4] px-3.5 py-2.5 dark:border-[#2F2924] dark:bg-[#14110E]">
                      <span className="text-xs font-black">
                        السيناريوهات التجريبية (بيانات حقيقية)
                      </span>
                      <button
                        type="button"
                        onClick={() => setDemoMenuOpen(false)}
                        className="rounded-md p-0.5 text-[#7A6E62] hover:bg-[#EAE2D6] dark:text-stone-400 dark:hover:bg-white/10 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {pendingScenarioId ? (
                      <div className="space-y-2.5 p-3.5 text-xs">
                        <p className="font-extrabold text-amber-900 dark:text-amber-300">
                          توجد تعديلات غير محفوظة في المسودة الحالية. هل تريد استبدالها بالسيناريو
                          التجريبي؟
                        </p>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setPendingScenarioId(null)}
                            className="rounded-lg border border-[#D8CEC0] px-3 py-1.5 font-bold dark:border-stone-700 cursor-pointer"
                          >
                            إلغاء
                          </button>
                          <button
                            type="button"
                            onClick={() => applyScenarioNow(pendingScenarioId)}
                            className="rounded-lg bg-[#161311] px-3 py-1.5 font-bold text-white dark:bg-[#0E6B4E] cursor-pointer"
                          >
                            نعم، تحميل السيناريو
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#F2ECE2] dark:divide-[#2A241F]">
                        {CPQ_DEMO_SCENARIOS.map((sc) => (
                          <button
                            key={sc.id}
                            type="button"
                            data-testid={`scenario-${sc.id}`}
                            onClick={() => requestScenarioLoad(sc.id)}
                            className="block w-full px-3.5 py-2.5 text-right transition hover:bg-[#FAF8F4] dark:hover:bg-[#221E1B] cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold">
                                {sc.titleAr}
                              </span>
                              <span className="rounded-md bg-[#F3EFE8] px-1.5 py-0.5 text-[10px] font-bold text-[#8F5924] dark:bg-stone-800 dark:text-[#E5B176]">
                                {sc.badgeAr}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#6E6256] dark:text-stone-400">
                              {sc.descriptionAr}
                            </p>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Print Technical Spec Sheet */}
              <button
                type="button"
                data-testid="open-print-spec"
                disabled={draft.lines.length === 0}
                onClick={() => setPrintModalOpen(true)}
                title="معاينة وطباعة الملخص الفني وعرض السعر"
                className="hidden h-8.5 items-center gap-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-[11.5px] font-bold text-[#171412] transition hover:border-[#B87A3D] disabled:opacity-35 sm:inline-flex dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>ملخص فني</span>
              </button>
            </div>
          </div>

          {/* 4-STEP ORDER WIZARD RIBBON + TELEMETRY & JSON TOOLS */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE2D6] pt-3 dark:border-[#2F2924]">
            <nav aria-label="خطوات إعداد الطلب" className="flex flex-wrap items-center gap-1.5">
              {wizardSteps.map((ws, idx) => {
                const isCurrent = step === ws.num;
                return (
                  <React.Fragment key={ws.num}>
                    <button
                      type="button"
                      data-testid={`wizard-step-${ws.num}`}
                      onClick={() => {
                        if (ws.num === 4) {
                          void handleProceedToReview();
                        } else {
                          setStep(ws.num);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        isCurrent
                          ? "bg-[#171412] text-white shadow-xs dark:bg-[#0E6B4E]"
                          : ws.completed && !ws.needsAttention
                            ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800/60"
                            : "bg-[#FAF8F4] text-[#574D43] hover:bg-[#EFE9DF] dark:bg-[#221E1B] dark:text-stone-300 dark:hover:bg-[#2B2520]"
                      }`}
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-full font-mono text-[10.5px] font-black ${
                          isCurrent
                            ? "bg-[#B87A3D] text-white"
                            : ws.completed && !ws.needsAttention
                              ? "bg-[#0E6B4E] text-white"
                              : "bg-[#E5DDD0] text-[#4A4138] dark:bg-stone-700 dark:text-stone-200"
                        }`}
                      >
                        {ws.completed && !ws.needsAttention ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          ws.num
                        )}
                      </span>
                      <span>{ws.labelAr}</span>
                      {ws.num === 2 && draftEval.totalBlockingCount > 0 && (
                        <span className="rounded-full bg-red-600 px-1.5 text-[10px] font-bold text-white">
                          {draftEval.totalBlockingCount}
                        </span>
                      )}
                    </button>
                    {idx < wizardSteps.length - 1 && (
                      <span className="h-[2px] w-4 rounded-full bg-[#DFD5C6] dark:bg-stone-700" aria-hidden="true" />
                    )}
                  </React.Fragment>
                );
              })}
            </nav>

            {/* Right Telemetry: Customer Pill + Autosave + JSON Export/Import */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {draft.customer && (
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="hidden items-center gap-1 rounded-lg border border-[#E2D9CC] bg-[#FAF8F4] px-2.5 py-1 font-bold text-[#3B332C] hover:border-[#B87A3D] md:inline-flex dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-200 cursor-pointer"
                >
                  <User className="h-3.5 w-3.5 text-[#B87A3D]" />
                  <span>{draft.customer.name}</span>
                </button>
              )}

              <div
                data-testid="autosave-status"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] bg-[#FAF8F4] px-2.5 py-1 font-semibold text-[#574D43] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-300"
              >
                {saveState === "saving" ? (
                  <>
                    <Cloud className="h-3.5 w-3.5 animate-pulse text-[#B87A3D]" />
                    <span>جارٍ حفظ المسودة...</span>
                  </>
                ) : isDirty ? (
                  <>
                    <Cloud className="h-3.5 w-3.5 text-amber-600" />
                    <span>توجد تغييرات غير محفوظة</span>
                  </>
                ) : saveState === "saved_db" ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#0E6B4E] dark:text-emerald-400" />
                    <span>
                      تم حفظ المسودة في النظام
                      {secondsAgo > 2 ? ` قبل ${secondsAgo} ث` : " للتو"}
                    </span>
                  </>
                ) : saveState === "saved_local" ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                    <span>تم حفظ المسودة محلياً</span>
                  </>
                ) : (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-red-600" />
                    <span>تعذر الحفظ — استخدم تصدير JSON</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={handleExportJson}
                title="تصدير المسودة JSON"
                className="hidden items-center gap-1 rounded-lg border border-[#E2D9CC] bg-white px-2 py-1 font-bold text-[#4A4138] hover:border-[#B87A3D] sm:inline-flex dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-200 cursor-pointer"
              >
                <Download className="h-3 w-3 text-[#B87A3D]" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileImportInputRef.current?.click()}
                title="استيراد مسودة JSON"
                className="hidden items-center gap-1 rounded-lg border border-[#E2D9CC] bg-white px-2 py-1 font-bold text-[#4A4138] hover:border-[#B87A3D] sm:inline-flex dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-200 cursor-pointer"
              >
                <Upload className="h-3 w-3 text-[#574D43] dark:text-stone-400" />
                <span>استيراد</span>
              </button>
              <input
                ref={fileImportInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportJsonFile}
                className="hidden"
              />
            </div>
          </div>
        </section>
        {/* STEP 1: CUSTOMER */}
        {step === 1 && (
          <CustomerStepPanel
            customers={customers}
            selectedCustomer={draft.customer}
            onSelectCustomer={(c) => {
              mutateDraft((prev) => ({ ...prev, customer: c }));
              showToast(`تم ربط العميل «${c.name}» بمسودة الطلب.`);
            }}
            onCreateCustomer={handleCreateCustomer}
            onProceedToDoors={() => setStep(2)}
          />
        )}

        {/* STEP 2: ADVANCED 3-ZONE VISUAL CPQ CONFIGURATOR */}
        {step === 2 && (
          <>
            {/* Mobile/Tablet Quick Lines Drawer Bar */}
            <div className="mb-3 flex items-center justify-between gap-2 xl:hidden">
              <button
                type="button"
                onClick={() => setMobileLinesDrawerOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#DFD6C7] bg-white px-3.5 py-2 text-xs font-extrabold text-[#161311] shadow-2xs"
              >
                <ListOrdered className="h-4 w-4 text-[#B87A3D]" />
                <span>قائمة الأبواب</span>
                <span className="rounded-full bg-[#161311] px-2 py-0.5 font-mono text-[10.5px] font-bold text-white">
                  {draft.lines.length}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(true)}
                  className="rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-2 text-[11px] font-bold text-[#3B332C]"
                >
                  إدخال جماعي
                </button>
                <button
                  type="button"
                  onClick={() => setTemplatesModalOpen(true)}
                  className="rounded-xl border border-[#DFD6C7] bg-white px-2.5 py-2 text-[11px] font-bold text-[#3B332C]"
                >
                  القوالب
                </button>
                <button
                  type="button"
                  onClick={() => handleAddLine()}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#161311] px-2.5 py-2 text-[11px] font-bold text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>باب</span>
                </button>
              </div>
            </div>

            {/* 3-ZONE GRID (Desktop xl: Right Lines Rail | Center Live Canvas | Left Properties & Pricing) */}
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
              {/* RIGHT ZONE (xl visible): Order Lines Manager */}
              <aside className="hidden xl:sticky xl:top-[126px] xl:col-span-3 xl:block xl:max-h-[calc(100vh-146px)]">
                <OrderLinesSidebar
                  lines={draft.lines}
                  activeLineId={activeLine?.lineId ?? null}
                  draftEval={draftEval}
                  onSelectLine={(id) => setActiveLineId(id)}
                  onAddLine={handleAddLine}
                  onDuplicateLine={handleDuplicateLine}
                  onOpenDuplicateWithSize={(id) => {
                    const found = draft.lines.find((l) => l.lineId === id) ?? null;
                    setDuplicateSizeLine(found);
                  }}
                  onDeleteLine={handleDeleteLine}
                  onReorderLines={handleReorderLines}
                  onOpenBulkModal={() => setBulkModalOpen(true)}
                  onOpenTemplatesModal={() => setTemplatesModalOpen(true)}
                />
              </aside>

              {/* CENTER + LEFT ZONES */}
              {activeLine && activeLineEval ? (
                <>
                  {/* CENTER ZONE: Sticky Mobile (unstick during Field Mode) / Sticky Desktop Live Door Canvas */}
                  <section
                    className={`z-20 lg:sticky lg:top-[126px] lg:col-span-7 xl:col-span-5 ${
                      fieldMeasurementMode ? "relative" : "sticky top-0"
                    }`}
                  >
                    <LiveDoorCanvas
                      config={activeLine.configuration}
                      evaluation={activeLineEval}
                      viewMode={viewMode}
                      onViewModeChange={setViewMode}
                      highlightedPart={highlightedPart}
                      onUpdateDimension={(field, value) =>
                        handleUpdateActiveConfig({ [field]: value })
                      }
                      onOpenPhotoModal={() => setPhotoModalOpen(true)}
                      photoCount={
                        draft.attachments.filter(
                          (a) => !a.lineId || a.lineId === activeLine.lineId
                        ).length
                      }
                      compactMobile={compactMobileCanvas}
                      onToggleCompactMobile={() => setCompactMobileCanvas((c) => !c)}
                    />

                    {/* Desktop Quick Action Strip below Canvas */}
                    <div className="mt-3 hidden items-center justify-between gap-2 rounded-2xl border border-[#E5DDD0] bg-white px-4 py-3 shadow-2xs lg:flex">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] px-3.5 py-2 text-xs font-extrabold text-[#161311] hover:bg-[#EFE9DF]"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                        <span>تعديل العميل</span>
                      </button>

                      <div className="flex items-center gap-2">
                        {draftEval.totalBlockingCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const firstErr = activeLineEval.messages.find(
                                (m) => m.severity === "blocking"
                              );
                              if (firstErr) {
                                handleJumpToField(
                                  firstErr.accordionSection,
                                  firstErr.fieldId
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-extrabold text-red-700"
                          >
                            <AlertCircle className="h-3.5 w-3.5" />
                            <span>إصلاح الأخطاء ({draftEval.totalBlockingCount})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setStep(3)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-[#0A553E]"
                        >
                          <span>التالي: المرفقات والدفعة</span>
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* LEFT ZONE: Properties Accordion + Pricing + BOM + Unified Validation */}
                  <section className="lg:col-span-5 xl:col-span-4">
                    <PropertiesAndPricingPanel
                      line={activeLine}
                      evaluation={activeLineEval}
                      draftEval={draftEval}
                      publishedCatalog={publishedCatalog}
                      roleContext={draft.roleContext}
                      openSections={openSections}
                      onToggleSection={(id) =>
                        setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }))
                      }
                      highlightedFieldId={highlightedFieldId}
                      onUpdateConfig={handleUpdateActiveConfig}
                      onUpdateLineMeta={handleUpdateActiveMeta}
                      onJumpToField={handleJumpToField}
                      onHighlightCanvasPart={setHighlightedPart}
                      onDuplicateForSplit={() => setDuplicateSizeLine(activeLine)}
                      fieldMeasurementMode={fieldMeasurementMode}
                      onExitFieldMode={() => setFieldMeasurementMode(false)}
                    />
                  </section>
                </>
              ) : (
                /* Empty Order Workspace State */
                <section
                  data-testid="empty-workspace-state"
                  className="lg:col-span-12 xl:col-span-9"
                >
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CBB9] bg-white px-6 py-16 text-center shadow-sm">
                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#B87A3D]/12 text-[#B87A3D]">
                      <Plus className="h-8 w-8" />
                    </div>
                    <h2 className="mt-4 text-xl font-black text-[#161311]">
                      مسودة الطلب فارغة — ابدأ بتصميم أول باب WPC
                    </h2>
                    <p className="mt-1.5 max-w-md text-sm text-[#6E6256]">
                      أضف باباً جديداً لمعاينته هندسياً وضبط مقاساته وموديله ولونه وحساب سعره وقائمة
                      مواده فوراً.
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleAddLine()}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-[#0A553E]"
                      >
                        <Plus className="h-4 w-4" />
                        <span>إضافة أول باب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkModalOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] px-5 py-3 text-sm font-extrabold text-[#161311] hover:border-[#B87A3D]"
                      >
                        <span>إدخال جماعي من Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTemplatesModalOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] px-5 py-3 text-sm font-extrabold text-[#161311] hover:border-[#0E6B4E]"
                      >
                        <span>البدء من قالب محفوظ</span>
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </>
        )}

        {/* STEP 3: ATTACHMENTS & PRELIMINARY PAYMENT */}
        {step === 3 && (
          <AttachmentsPaymentStep
            attachments={draft.attachments}
            photoPreviews={photoPreviews}
            paymentInfo={draft.paymentInfo}
            orderNotes={draft.notes}
            draftEval={draftEval}
            onUpdatePayment={(patch: Partial<CpqPaymentInfo>) =>
              mutateDraft((prev) => ({
                ...prev,
                paymentInfo: { ...prev.paymentInfo, ...patch },
              }))
            }
            onUpdateOrderNotes={(notes) => mutateDraft((prev) => ({ ...prev, notes }))}
            onOpenPhotoModal={() => setPhotoModalOpen(true)}
            onRemoveAttachment={(id) =>
              mutateDraft((prev) => ({
                ...prev,
                attachments: prev.attachments.filter((a) => a.id !== id),
              }))
            }
            onBackToDoors={() => setStep(2)}
            onProceedToReview={() => void handleProceedToReview()}
          />
        )}
      </main>

      {/* MOBILE / TABLET SLIDE-OVER ORDER LINES DRAWER */}
      {mobileLinesDrawerOpen && (
        <div className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-xs xl:hidden">
          <div className="relative h-full w-full max-w-sm bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileLinesDrawerOpen(false)}
              aria-label="إغلاق قائمة الأبواب"
              className="absolute top-3 left-3 z-10 rounded-xl bg-[#F3EFE8] p-1.5 text-[#161311]"
            >
              <X className="h-4 w-4" />
            </button>
            <OrderLinesSidebar
              lines={draft.lines}
              activeLineId={activeLine?.lineId ?? null}
              draftEval={draftEval}
              onSelectLine={(id) => {
                setActiveLineId(id);
                setMobileLinesDrawerOpen(false);
              }}
              onAddLine={handleAddLine}
              onDuplicateLine={handleDuplicateLine}
              onOpenDuplicateWithSize={(id) => {
                const found = draft.lines.find((l) => l.lineId === id) ?? null;
                setDuplicateSizeLine(found);
                setMobileLinesDrawerOpen(false);
              }}
              onDeleteLine={handleDeleteLine}
              onReorderLines={handleReorderLines}
              onOpenBulkModal={() => {
                setMobileLinesDrawerOpen(false);
                setBulkModalOpen(true);
              }}
              onOpenTemplatesModal={() => {
                setMobileLinesDrawerOpen(false);
                setTemplatesModalOpen(true);
              }}
            />
          </div>
          <div className="flex-1" onClick={() => setMobileLinesDrawerOpen(false)} />
        </div>
      )}

      {/* MOBILE FIXED BOTTOM PRICE & ACTION BAR (Respects safe-area-inset) */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E5DDD0] bg-white/95 px-3 pt-2.5 shadow-[0_-6px_20px_rgba(22,19,17,0.08)] backdrop-blur-md lg:hidden"
        style={{ paddingBottom: "calc(0.65rem + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <span dir="ltr" className="font-mono text-sm font-black text-[#0E6B4E]">
                {formatSarFromHalala(draftEval.grandTotalHalala)}
              </span>
              {draftEval.totalBlockingCount > 0 && (
                <span className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {draftEval.totalBlockingCount} موانع
                </span>
              )}
            </div>
            <div className="text-[10.5px] text-[#6E6256]">
              {draftEval.totalLines} بند • {draftEval.totalUnits} وحدة (تقديري شامل 15%)
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {draftEval.totalBlockingCount > 0 && activeLineEval && step === 2 && (
              <button
                type="button"
                onClick={() => {
                  const firstErr = activeLineEval.messages.find(
                    (m) => m.severity === "blocking"
                  );
                  if (firstErr) {
                    handleJumpToField(firstErr.accordionSection, firstErr.fieldId);
                  }
                }}
                className="rounded-xl border border-red-300 bg-red-50 px-2.5 py-2 text-[11px] font-extrabold text-red-700"
              >
                إصلاح الأخطاء
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (step === 1) setStep(2);
                else if (step === 2) setStep(3);
                else void handleProceedToReview();
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white shadow-sm"
            >
              <span>
                {step === 1
                  ? "الأبواب"
                  : step === 2
                    ? "المرفقات والدفعة"
                    : "المراجعة والإرسال"}
              </span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* MODALS SUITE */}
      <BulkEntryModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        existingLinesCount={draft.lines.length}
        onCommitLines={(newLines) => {
          mutateDraft((prev) => {
            // Re-sequence temporary IDs cleanly without reusing deleted IDs carelessly
            let acc = [...prev.lines];
            for (const nl of newLines) {
              const uniqueId = createTemporaryLineId(acc);
              acc = [...acc, { ...nl, lineId: uniqueId }];
            }
            return { ...prev, lines: acc };
          });
          setStep(2);
          showToast(`تمت إضافة ${newLines.length} بنود إلى مسودة الطلب.`);
        }}
      />

      <TemplatesModal
        open={templatesModalOpen}
        onClose={() => setTemplatesModalOpen(false)}
        templates={templates}
        currentConfig={activeLine?.configuration ?? null}
        onSaveTemplate={handleSaveTemplate}
        onRenameTemplate={handleRenameTemplate}
        onDeleteTemplate={handleDeleteTemplate}
        onApplyToNewLine={(tpl) => {
          const newId = createTemporaryLineId(draft.lines);
          const line = createNewLine(draft.lines, {
            lineId: newId,
            locationNote: tpl.name,
            configuration: { ...tpl.configuration },
          });
          mutateDraft((prev) => ({ ...prev, lines: [...prev.lines, line] }));
          setActiveLineId(newId);
          setStep(2);
          showToast(`تم تطبيق القالب «${tpl.name}» كبند جديد (${newId}).`);
        }}
        onApplyToCurrentLine={(tpl) => {
          if (!activeLine) return;
          handleUpdateActiveConfig({ ...tpl.configuration });
          showToast(`تم تطبيق مواصفات القالب «${tpl.name}» على البند ${activeLine.lineId}.`);
        }}
      />

      <PhotoAnnotationModal
        open={photoModalOpen}
        onClose={() => setPhotoModalOpen(false)}
        activeLineId={activeLine?.lineId ?? null}
        defaultWidthMm={activeLine?.configuration.openingWidthMm ?? 900}
        defaultHeightMm={activeLine?.configuration.openingHeightMm ?? 2100}
        onAddAttachment={(meta: AttachmentMeta, previewDataUrl: string) => {
          setPhotoPreviews((prev) => ({ ...prev, [meta.id]: previewDataUrl }));
          mutateDraft((prev) => ({
            ...prev,
            attachments: [...prev.attachments, meta],
          }));
          showToast("تمت إضافة صورة الفتحة مع علامات القياس إلى المسودة.");
        }}
      />

      <DuplicateWithSizeModal
        line={duplicateSizeLine}
        onClose={() => setDuplicateSizeLine(null)}
        onConfirm={handleDuplicateWithSize}
      />

      <ReviewReadinessModal
        open={reviewModalOpen}
        onClose={() => setReviewModalOpen(false)}
        draft={draft}
        draftEval={draftEval}
        readiness={readiness}
        onExportJson={handleExportJson}
        onJumpToIssue={(targetStep, lineId, fieldId) => {
          setStep(targetStep);
          if (lineId) setActiveLineId(lineId);
          if (fieldId && targetStep === 2) {
            const targetLine = draft.lines.find((l) => l.lineId === lineId);
            const ev = targetLine ? draftEval.lineEvaluations[targetLine.lineId] : null;
            const msg = ev?.messages.find((m) => m.fieldId === fieldId);
            if (msg) {
              setTimeout(() => handleJumpToField(msg.accordionSection, msg.fieldId), 80);
            }
          }
        }}
      />

      <PrintSpecSummaryModal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        draft={draft}
        draftEval={draftEval}
      />
    </SindeanAppShell>
  );
}
