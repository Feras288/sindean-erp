"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  Copy,
  Eye,
  FileJson,
  FlaskConical,
  GitBranch,
  Grid3X3,
  History,
  KeyRound,
  Layers,
  Lock,
  Palette,
  Pencil,
  Plus,
  RefreshCcw,
  Rocket,
  RotateCcw,
  Search,
  ShieldAlert,
  Workflow,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
} from "@/components/ui";
import { FilmSwatchSvg } from "@/components/inventory/FilmSwatchSvg";
import {
  CATALOG_STUDIO_ROLES,
  CATALOG_STUDIO_TABS,
  MATERIAL_CATEGORY_LABELS_AR,
  STATION_META_BY_CODE,
} from "@/domain/catalog-studio/config";
import {
  buildCompatibilityMatrixCells,
  computeCatalogOverviewKpis,
  computeFinishStockAvailability,
  formatSarFromHalala,
  formatSignedSarDeltaFromHalala,
  getMaterialDependencies,
  getModelBomRulesCount,
  getModelCompatibleFinishesCount,
  validateModelRouting,
} from "@/domain/catalog-studio/engine";
import type {
  CatalogBomRule,
  CatalogFinishItem,
  CatalogFrameTrimItem,
  CatalogLockItem,
  CatalogMaterialMasterItem,
  CatalogModelItem,
  CatalogRoutingDefinition,
  CatalogStudioRoleKey,
  CatalogStudioTabKey,
  CatalogStudioWorkspaceResponse,
  ComputedCompatibilityCell,
} from "@/domain/catalog-studio/types";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";
import {
  CatalogDoorPreviewSvg,
  FrameTrimSchematicSvg,
} from "./CatalogDoorPreviewSvg";
import {
  ArchiveConfirmModal,
  CompatibilityCellModal,
  FinishEditorModal,
  FrameTrimEditorModal,
  ImportExportModal,
  LockEditorModal,
  MaterialEditorModal,
  PublishReviewModal,
  VersionsAndAuditModal,
} from "./CatalogEntityModals";
import { CatalogModelStudioDrawer } from "./CatalogModelStudioDrawer";
import { CatalogSandboxModal } from "./CatalogSandboxModal";

interface CatalogStudioClientProps {
  initialWorkspace: CatalogStudioWorkspaceResponse;
  initialTab?: CatalogStudioTabKey;
  initialEditModelCode?: string | null;
  initialOpenSandbox?: boolean;
}

interface ToastItem {
  id: number;
  kind: "success" | "error";
  text: string;
}

export function CatalogStudioClient({
  initialWorkspace,
  initialTab = "models",
  initialEditModelCode = null,
  initialOpenSandbox = false,
}: CatalogStudioClientProps) {
  const [workspace, setWorkspace] =
    useState<CatalogStudioWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<CatalogStudioRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<CatalogStudioTabKey>(initialTab);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "ARCHIVED">("ALL");
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);

  // Mobile Compatibility Matrix Model Selector (390px ergonomic rule!)
  const [mobileCompatModel, setMobileCompatModel] = useState<string>("FLAT");
  const [hoveredMatrixCoord, setHoveredMatrixCoord] = useState<{
    modelCode: string;
    finishCode: string;
  } | null>(null);

  // Studio Drawers & Modals
  const [modelDrawer, setModelDrawer] = useState<{
    open: boolean;
    model: CatalogModelItem | null;
    isNew: boolean;
    cloneFromModelCode?: string | null;
    tab: "details" | "routing" | "bom";
  }>(() => {
    if (initialEditModelCode) {
      const found = initialWorkspace.draftSnapshot.models.find(
        (m) => m.code.toUpperCase() === initialEditModelCode.toUpperCase()
      );
      if (found) {
        return { open: true, model: found, isNew: false, tab: "details" };
      }
    }
    return { open: false, model: null, isNew: false, tab: "details" };
  });

  const [sandboxOpen, setSandboxOpen] = useState(initialOpenSandbox);
  const [sandboxModelCode, setSandboxModelCode] = useState<string | null>(null);

  const [finishModal, setFinishModal] = useState<{
    open: boolean;
    item: CatalogFinishItem | null;
    isNew: boolean;
  }>({ open: false, item: null, isNew: false });

  const [lockModal, setLockModal] = useState<{
    open: boolean;
    item: CatalogLockItem | null;
    isNew: boolean;
  }>({ open: false, item: null, isNew: false });

  const [frameModal, setFrameModal] = useState<{
    open: boolean;
    item: CatalogFrameTrimItem | null;
    isNew: boolean;
  }>({ open: false, item: null, isNew: false });

  const [materialModal, setMaterialModal] = useState<{
    open: boolean;
    item: CatalogMaterialMasterItem | null;
    isNew: boolean;
  }>({ open: false, item: null, isNew: false });

  const [compatCellModal, setCompatCellModal] =
    useState<ComputedCompatibilityCell | null>(null);

  const [archiveModal, setArchiveModal] = useState<{
    open: boolean;
    entityType: "MODEL" | "FINISH" | "LOCK" | "FRAME_TRIM" | "MATERIAL";
    entityId: string;
    entityCode: string;
    entityLabelAr: string;
    targetStatus: "ACTIVE" | "ARCHIVED";
    dependentsCount: number;
    dependentsWarningAr: string | null;
  } | null>(null);

  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [versionsModal, setVersionsModal] = useState<{
    open: boolean;
    mode: "versions" | "audit";
  }>({ open: false, mode: "versions" });
  const [importExportOpen, setImportExportOpen] = useState(false);

  // Deterministic live Riyadh clock initialized from server generatedAt (ZERO hydration mismatch!)
  const initialMs = useMemo(() => {
    const t = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(t) ? t : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState(initialMs);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Fixed corner toasts (ZERO layout shift!)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((kind: "success" | "error", text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const perms = CATALOG_STUDIO_ROLES[role] ?? CATALOG_STUDIO_ROLES.factory_manager;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  const draft = workspace.draftSnapshot;
  const published = workspace.publishedSnapshot;

  // Derived Single Source of Truth Metrics, Diff & Validation
  const { kpis, diff, validationErrors } = useMemo(
    () => computeCatalogOverviewKpis(published, draft),
    [published, draft]
  );

  const matrixCells = useMemo(
    () =>
      buildCompatibilityMatrixCells(
        draft,
        published,
        workspace.liveInventoryByMaterialId
      ),
    [draft, published, workspace.liveInventoryByMaterialId]
  );

  const cellByPair = useMemo(
    () => new Map(matrixCells.map((c) => [`${c.modelCode}::${c.finishCode}`, c])),
    [matrixCells]
  );

  // Server action runner
  const runAction = async (payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch("/api/catalog-studio/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, role }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        messageAr?: string;
        error?: string;
        workspace?: CatalogStudioWorkspaceResponse;
      };
      if (!res.ok || !data.workspace) {
        notify("error", data.error ?? "تعذر تنفيذ الإجراء المطلوب.");
        return false;
      }
      setWorkspace(data.workspace);
      if (data.messageAr) notify("success", data.messageAr);
      return true;
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتنفيذ إجراء الكتالوج.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleRoleSwitch = async (nextRole: CatalogStudioRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/catalog-studio?role=${encodeURIComponent(nextRole)}`
      );
      const data = (await res.json()) as CatalogStudioWorkspaceResponse & {
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تبديل الدور.");
        return;
      }
      setRole(nextRole);
      setWorkspace(data);
      if (!CATALOG_STUDIO_ROLES[nextRole].canViewBomAndRouting && activeTab === "materials") {
        setActiveTab("models");
      }
      notify(
        "success",
        `تم التبديل إلى دور «${CATALOG_STUDIO_ROLES[nextRole].titleAr}» (${CATALOG_STUDIO_ROLES[nextRole].actorName}).`
      );
    } catch {
      notify("error", "تعذر الاتصال بالخادم لتبديل الدور.");
    } finally {
      setBusy(false);
    }
  };

  // Filtered lists per tab
  const q = searchQuery.trim().toLowerCase();
  const matchStatus = (st: "ACTIVE" | "ARCHIVED") =>
    statusFilter === "ALL" || st === statusFilter;

  const filteredModels = useMemo(
    () =>
      draft.models.filter(
        (m) =>
          matchStatus(m.status) &&
          (!q ||
            `${m.code} ${m.nameAr} ${m.nameEn} ${m.descriptionAr}`
              .toLowerCase()
              .includes(q))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft.models, statusFilter, q]
  );

  const filteredFinishes = useMemo(
    () =>
      draft.finishes.filter(
        (f) =>
          matchStatus(f.status) &&
          (!q ||
            `${f.code} ${f.sku} ${f.nameAr} ${f.finishTypeAr} ${f.linkedMaterialId}`
              .toLowerCase()
              .includes(q))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft.finishes, statusFilter, q]
  );

  const filteredLocks = useMemo(
    () =>
      draft.locks.filter(
        (l) =>
          matchStatus(l.status) &&
          (!q ||
            `${l.code} ${l.nameAr} ${l.lockTypeAr} ${l.linkedMaterialId}`
              .toLowerCase()
              .includes(q))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft.locks, statusFilter, q]
  );

  const filteredFrames = useMemo(
    () =>
      draft.framesAndTrims.filter(
        (ft) =>
          matchStatus(ft.status) &&
          (!q ||
            `${ft.code} ${ft.nameAr} ${ft.itemKind} ${ft.descriptionAr}`
              .toLowerCase()
              .includes(q))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft.framesAndTrims, statusFilter, q]
  );

  const filteredMaterials = useMemo(
    () =>
      draft.materials.filter(
        (m) =>
          matchStatus(m.status) &&
          (!q ||
            `${m.code} ${m.nameAr} ${m.category} ${m.unit} ${m.usageDescriptionAr}`
              .toLowerCase()
              .includes(q))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft.materials, statusFilter, q]
  );

  // Context-aware "Add Item" handler
  const handleAddPrimaryItem = () => {
    if (!perms.canEditDraft) return;
    const nowIso = new Date().toISOString();
    if (activeTab === "models") {
      setModelDrawer({
        open: true,
        isNew: true,
        tab: "details",
        model: {
          id: `MOD-${Date.now().toString(36).toUpperCase()}`,
          code: `MOD-${draft.models.length + 1}`,
          nameAr: "",
          nameEn: "",
          subtitleAr: "موديل WPC صناعي جديد",
          descriptionAr: "",
          basePriceHalala: 95000,
          svgStyle: "flat",
          hasGlassInsert: false,
          customImageDataUrl: null,
          customImageName: null,
          customImageEmbedded: false,
          status: "ACTIVE",
          definitionVersion: "MOD-V1",
          defaultWidthMm: 900,
          defaultHeightMm: 2100,
          defaultWallThicknessMm: 150,
          updatedAt: nowIso,
          updatedBy: perms.actorName,
        },
      });
    } else if (activeTab === "finishes") {
      setFinishModal({
        open: true,
        isNew: true,
        item: {
          id: `FIN-${Date.now().toString(36).toUpperCase()}`,
          code: `custom_finish_${draft.finishes.length + 1}`,
          sku: `WPC-CF0${draft.finishes.length + 1}`,
          nameAr: "",
          nameEn: "",
          finishTypeAr: "خشبي — تشطيب خاص",
          descriptionAr: "",
          visualPattern: "wood_light_oak",
          baseHex: "#C79C6E",
          grainHex: "#9F7446",
          highlightHex: "#DFBC91",
          frameHex: "#B58A5C",
          isLightSurface: true,
          priceDeltaHalala: 7500,
          linkedMaterialId: "MAT-FILM-LO02",
          customerAvailabilityThreshold: 15,
          visibilityPolicy: "SHOW_UNAVAILABLE_BADGE",
          customImageDataUrl: null,
          customImageName: null,
          status: "ACTIVE",
          updatedAt: nowIso,
          updatedBy: perms.actorName,
        },
      });
    } else if (activeTab === "locks") {
      setLockModal({
        open: true,
        isNew: true,
        item: {
          id: `LCK-${Date.now().toString(36).toUpperCase()}`,
          code: `LOCK-NEW-${draft.locks.length + 1}`,
          nameAr: "",
          nameEn: "",
          lockTypeAr: "قفل خاص",
          descriptionAr: "",
          priceDeltaHalala: 5000,
          linkedMaterialId: "MAT-LOCK-001",
          compatibleModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
          requiresSpecialNote: false,
          iconStyle: "standard",
          customImageDataUrl: null,
          customImageName: null,
          status: "ACTIVE",
          updatedAt: nowIso,
          updatedBy: perms.actorName,
        },
      });
    } else if (activeTab === "frames_trims") {
      setFrameModal({
        open: true,
        isNew: true,
        item: {
          id: `FT-${Date.now().toString(36).toUpperCase()}`,
          code: `FRM-NEW-${draft.framesAndTrims.length + 1}`,
          itemKind: "FRAME",
          nameAr: "",
          nameEn: "",
          descriptionAr: "",
          minWallThicknessMm: 100,
          maxWallThicknessMm: 200,
          priceDeltaHalala: 8000,
          linkedMaterialId: "MAT-FRAME-001",
          piecesPerDoorHint: 1,
          finishRequirementAr: "مطابق لفيلم تشطيب الباب",
          compatibleModelCodes: ["FLAT", "LINE-H", "GLASS-S"],
          status: "ACTIVE",
          updatedAt: nowIso,
          updatedBy: perms.actorName,
        },
      });
    } else if (activeTab === "materials") {
      setMaterialModal({
        open: true,
        isNew: true,
        item: {
          id: `MAT-NEW-${draft.materials.length + 1}`,
          code: `MAT-NEW-${draft.materials.length + 1}`,
          nameAr: "",
          nameEn: "",
          category: "RAW_MATERIALS",
          unit: "قطعة",
          unitKind: "PIECE",
          decimalPrecision: 0,
          defaultWasteRate: 0.05,
          usageDescriptionAr: "",
          hasInventoryLink: false,
          historicallyUsedInOrders: false,
          status: "ACTIVE",
          updatedAt: nowIso,
          updatedBy: perms.actorName,
        },
      });
    }
  };

  const addLabelByTab: Record<CatalogStudioTabKey, string> = {
    models: "إضافة موديل باب",
    finishes: "إضافة لون تشطيب",
    locks: "إضافة نوع قفل",
    frames_trims: "إضافة حلق / برواز",
    materials: "تعريف مادة جديدة",
  };

  // Helper to check if entity has unpublished edits
  const diffCodeSet = useMemo(
    () => new Set(diff.entries.map((e) => e.entityCode)),
    [diff.entries]
  );

  const cardBg = darkMode
    ? "bg-[#1E1A17] border-[#352E28]"
    : "bg-white border-[#E3D9CB]";
  const mutedText = darkMode ? "text-[#A89C8E]" : "text-[#5C534B]";

  const visibleTabs = useMemo(
    () =>
      CATALOG_STUDIO_TABS.filter((t) =>
        t.key === "materials" ? perms.canViewBomAndRouting : true
      ),
    [perms.canViewBomAndRouting]
  );

  return (
    <SindeanAppShell
      activeNavId="catalog-studio"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "الكتالوج والمنتجات" }]}
      headerBadge={
        <span
          className="hidden rounded-md bg-[#0E6B4E]/15 px-2 py-0.5 font-mono text-[10px] font-black text-[#0E6B4E] sm:inline-block dark:text-emerald-300"
          dir="ltr"
        >
          {workspace.currentPublishedVersion}
        </span>
      }
      headerSearch={
        <div className="relative">
          <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[#8C7F70]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="بحث بالرمز أو الاسم أو المادة..."
            className={`w-full rounded-xl border py-1.5 pl-3 pr-8 text-xs outline-none ${
              darkMode
                ? "border-[#3A332C] bg-[#141210] text-[#F5EFE7]"
                : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412]"
            }`}
          />
        </div>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => handleRoleSwitch(next as CatalogStudioRoleKey),
        options: (
          Object.keys(CATALOG_STUDIO_ROLES) as CatalogStudioRoleKey[]
        ).map((rk) => ({
          value: rk,
          labelAr: CATALOG_STUDIO_ROLES[rk].titleAr,
          shortLabelAr: CATALOG_STUDIO_ROLES[rk].titleAr,
          actorName: CATALOG_STUDIO_ROLES[rk].actorName,
        })),
      }}
      notifications={{
        localTitleAr: "تنبيهات الكتالوج",
        scopeRole: role,
        localBadgeCount:
          kpis.blockingValidationErrorsCount > 0
            ? kpis.blockingValidationErrorsCount
            : kpis.unpublishedChangesCount,
        emptyLocalTextAr: "الكتالوج سليم تماماً ومتطابق مع الإصدار المنشور.",
        localAlerts: [
          ...validationErrors.map((err) => ({
            id: err.id,
            titleAr: err.messageAr,
            badgeAr: err.entityCode,
            severity: "critical" as const,
          })),
          ...(diff.totalChanges > 0
            ? [
                {
                  id: "catalog-unpublished-diff",
                  titleAr: `يوجد ${diff.totalChanges} تعديلاً غير منشور داخل المسودة`,
                  badgeAr: workspace.activeDraftCode,
                  severity: "warning" as const,
                },
              ]
            : []),
        ],
      }}
    >
      {/* Main Workspace Container */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 p-4 sm:p-6">
            {/* Page Title + Context Actions Header (Unified SindeanPageHeader) */}
            <SindeanPageHeader
              title="الكتالوج والمنتجات"
              badges={
                <>
                  <SindeanStatusBadge tone="emerald">
                    <span>المنشور:</span>{" "}
                    <span dir="ltr" className="font-mono font-black">
                      {workspace.currentPublishedVersion}
                    </span>
                  </SindeanStatusBadge>
                  <SindeanStatusBadge tone="neutral" mono>
                    {riyadhClock.timeAr}
                  </SindeanStatusBadge>
                  {!workspace.restrictedExternalRole && kpis.unpublishedChangesCount > 0 && (
                    <SindeanStatusBadge tone="warning">
                      <span className="inline-flex items-center gap-1">
                        <GitBranch className="h-3.5 w-3.5 shrink-0" />
                        <span>تغييرات غير منشورة ({kpis.unpublishedChangesCount})</span>
                      </span>
                    </SindeanStatusBadge>
                  )}
                  {!workspace.restrictedExternalRole && kpis.blockingValidationErrorsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setPublishModalOpen(true)}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white cursor-pointer"
                    >
                      <AlertOctagon className="h-3.5 w-3.5" />
                      <span>{kpis.blockingValidationErrorsCount} خطأ يمنع النشر</span>
                    </button>
                  )}
                </>
              }
              description="إدارة موديلات الأبواب والمكونات وقواعد التسعير والتوافق ومسارات التصنيع — «عرّف المنتج مرة واحدة، واستخدم تعريفه بصورة متسقة في التسعير والطلبات والمخزون والتصنيع»."
              notice={`المستخدم الحالي: ${perms.actorName} (${perms.titleAr}) — ${perms.scopeSummaryAr}`}
              actions={
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSandboxModelCode(null);
                      setSandboxOpen(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#B87A3D]/45 bg-[#B87A3D]/10 px-3 text-xs font-bold text-[#8F5924] hover:bg-[#B87A3D]/20 dark:text-[#E2B078] cursor-pointer"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    <span>معاينة الباب واختبار BOM</span>
                  </button>

                  {perms.canEditDraft && (
                    <button
                      type="button"
                      onClick={handleAddPrimaryItem}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#171412] px-3 text-xs font-bold text-white hover:bg-[#2C2723] dark:bg-[#D19A5E] dark:text-[#171412] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{addLabelByTab[activeTab]}</span>
                    </button>
                  )}

                  {perms.canPublishVersion && (
                    <button
                      type="button"
                      onClick={() => setPublishModalOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 text-xs font-bold text-white shadow-xs hover:bg-[#0B5940] cursor-pointer"
                    >
                      <Rocket className="h-3.5 w-3.5" />
                      <span>
                        {kpis.unpublishedChangesCount > 0
                          ? `مراجعة ونشر (${kpis.unpublishedChangesCount})`
                          : "مراجعة ونشر التعديلات"}
                      </span>
                    </button>
                  )}

                  {perms.canViewAuditAndVersions && (
                    <button
                      type="button"
                      onClick={() => setVersionsModal({ open: true, mode: "versions" })}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>الإصدارات والسجل</span>
                    </button>
                  )}

                  {perms.canImportExport && (
                    <button
                      type="button"
                      onClick={() => setImportExportOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      <span>استيراد / تصدير JSON</span>
                    </button>
                  )}

                  {perms.canEditDraft && kpis.unpublishedChangesCount > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runAction({ action: "DISCARD_DRAFT_CHANGES" })}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>تجاهل المسودة</span>
                    </button>
                  )}
                </>
              }
            />

            {/* External Role Restriction Banner (Server-Enforced!) */}
            {workspace.restrictedExternalRole && (
              <section className="rounded-2xl border border-amber-400 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-100">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>عرض خارجي مقيد (صلاحية {perms.titleAr})</span>
                </div>
                <p className="mt-1">
                  يُظهر النظام هنا المنتجات والخيارات <strong>المنشورة والنشطة فقط ({workspace.currentPublishedVersion})</strong>. تم حجب المسودات غير المنشورة، قواعد BOM الداخلية، أرصدة المستودع، مسارات التشغيل التفصيلية، وسجل التغييرات الإداري من جهة الخادم.
                </p>
              </section>
            )}

            {/* 8 Dynamic Derived Catalog Status KPIs (Unified SindeanKpiCard) */}
            {!workspace.restrictedExternalRole && (
              <section className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
                <SindeanKpiCard
                  compact
                  label="الموديلات المنشورة"
                  value={kpis.publishedActiveModels}
                  tone="emerald"
                  onClick={() => {
                    setActiveTab("models");
                    setStatusFilter("ACTIVE");
                  }}
                />
                <SindeanKpiCard
                  compact
                  label="الألوان المنشورة"
                  value={kpis.publishedActiveFinishes}
                  tone="neutral"
                  onClick={() => {
                    setActiveTab("finishes");
                    setStatusFilter("ACTIVE");
                  }}
                />
                <SindeanKpiCard
                  compact
                  label="الأقفال النشطة"
                  value={kpis.activeLocks}
                  tone="neutral"
                  onClick={() => {
                    setActiveTab("locks");
                    setStatusFilter("ACTIVE");
                  }}
                />
                <SindeanKpiCard
                  compact
                  label="الحلوق والبراويز"
                  value={kpis.activeFramesAndTrims}
                  tone="neutral"
                  onClick={() => {
                    setActiveTab("frames_trims");
                    setStatusFilter("ACTIVE");
                  }}
                />
                <SindeanKpiCard
                  compact
                  label="المواد المعرّفة"
                  value={kpis.definedMaterials}
                  tone="bronze"
                  onClick={() => {
                    if (perms.canViewBomAndRouting) {
                      setActiveTab("materials");
                      setStatusFilter("ALL");
                    }
                  }}
                />
                <SindeanKpiCard
                  compact
                  label="تغييرات غير منشورة"
                  value={kpis.unpublishedChangesCount}
                  tone={kpis.unpublishedChangesCount > 0 ? "warning" : "neutral"}
                  onClick={() => setPublishModalOpen(true)}
                />
                <SindeanKpiCard
                  compact
                  label="العناصر المؤرشفة"
                  value={kpis.archivedItemsCount}
                  tone="neutral"
                  active={statusFilter === "ARCHIVED"}
                  onClick={() => setStatusFilter(statusFilter === "ARCHIVED" ? "ALL" : "ARCHIVED")}
                />
                <SindeanKpiCard
                  compact
                  label="أخطاء تمنع النشر"
                  value={kpis.blockingValidationErrorsCount}
                  tone={kpis.blockingValidationErrorsCount > 0 ? "danger" : "emerald"}
                  onClick={() => setPublishModalOpen(true)}
                />
              </section>
            )}

            {/* 5 Mandatory Primary Tabs + Filter Toolbar */}
            <section className={`rounded-2xl border p-3 ${cardBg}`}>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div
                  role="tablist"
                  aria-label="أقسام الكتالوج والمنتجات"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {visibleTabs.map((tab) => {
                    const active = activeTab === tab.key;
                    const Icon =
                      tab.key === "models"
                        ? Layers
                        : tab.key === "finishes"
                          ? Palette
                          : tab.key === "locks"
                            ? KeyRound
                            : tab.key === "frames_trims"
                              ? Grid3X3
                              : Boxes;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.key)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                          active
                            ? "bg-[#171412] text-white shadow-xs dark:bg-[#D19A5E] dark:text-[#171412]"
                            : darkMode
                              ? "text-[#C5B9AA] hover:bg-[#2A241F]"
                              : "text-[#5C534B] hover:bg-[#F3EDE3]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.labelAr}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Search (Mobile) + Active/Archived Filter */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 md:hidden">
                    <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-[#8C7F70]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="بحث..."
                      className={`w-full rounded-xl border py-1.5 pl-3 pr-8 text-xs ${
                        darkMode
                          ? "border-[#3A332C] bg-[#141210]"
                          : "border-[#DFD5C6] bg-[#FAF8F5]"
                      }`}
                    />
                  </div>
                  <div className="inline-flex rounded-xl border border-[#DFD5C6] p-0.5 text-xs dark:border-[#3A332C]">
                    {(
                      [
                        ["ALL", "الكل"],
                        ["ACTIVE", "النشط"],
                        ["ARCHIVED", "المؤرشف"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setStatusFilter(key)}
                        className={`rounded-lg px-2.5 py-1 font-bold ${
                          statusFilter === key
                            ? "bg-[#0E6B4E] text-white"
                            : mutedText
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* ===================================================================== */}
            {/* TAB 1: DOOR MODELS + PROMINENT COMPATIBILITY MATRIX + FROZEN ORDERS   */}
            {/* ===================================================================== */}
            {activeTab === "models" && (
              <div className="space-y-6">
                {/* Door Model Cards Grid */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredModels.map((m) => {
                    const compatCount = getModelCompatibleFinishesCount(draft, m.code);
                    const bomCount = getModelBomRulesCount(draft, m.code);
                    const routing = draft.routingDefinitions.find(
                      (rt) => rt.modelCode === m.code
                    );
                    const rtVal = routing ? validateModelRouting(routing) : null;
                    const hasDraftChange =
                      diffCodeSet.has(m.code) ||
                      diff.entries.some(
                        (e) =>
                          (e.category === "ROUTING" && e.entityCode === m.code) ||
                          (e.category === "COMPATIBILITY" &&
                            e.entityCode.startsWith(`${m.code}::`))
                      );
                    const previewFinish =
                      draft.finishes.find(
                        (f) => f.code === (m.code === "GLASS-S" ? "snow_white" : "light_oak")
                      ) ?? draft.finishes[0];

                    return (
                      <article
                        key={m.id}
                        className={`flex flex-col overflow-hidden rounded-3xl border shadow-xs transition ${
                          m.status === "ARCHIVED" ? "opacity-75" : ""
                        } ${cardBg}`}
                      >
                        <div className="grid grid-cols-12 gap-3 p-4">
                          <div className="col-span-5">
                            <CatalogDoorPreviewSvg
                              model={m}
                              finish={previewFinish}
                              widthMm={m.defaultWidthMm}
                              heightMm={m.defaultHeightMm}
                              wallThicknessMm={m.defaultWallThicknessMm}
                              openingDirection="right_push"
                              compact
                              darkMode={darkMode}
                              className="h-44"
                            />
                          </div>
                          <div className="col-span-7 flex flex-col justify-between">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="rounded-lg bg-[#171412] px-2 py-0.5 font-mono text-[11px] font-black text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                                  dir="ltr"
                                >
                                  {m.code}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    m.status === "ACTIVE"
                                      ? "bg-emerald-100 text-emerald-900"
                                      : "bg-stone-200 text-stone-700"
                                  }`}
                                >
                                  {m.status === "ACTIVE" ? "نشط" : "مؤرشف"}
                                </span>
                                {hasDraftChange && (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    معدّل بالمسودة
                                  </span>
                                )}
                              </div>
                              <h3 className="mt-1.5 font-display text-base font-black">
                                {m.nameAr}
                              </h3>
                              <p className={`mt-1 line-clamp-2 text-xs ${mutedText}`}>
                                {m.descriptionAr}
                              </p>
                            </div>

                            <div className="mt-2 rounded-xl bg-[#FAF7F2] px-3 py-2 dark:bg-[#161311]">
                              <div className={`text-[10px] ${mutedText}`}>السعر الأساسي (قبل الخيارات والضريبة)</div>
                              <div
                                className="font-mono text-base font-black text-[#0E6B4E] dark:text-emerald-400"
                                dir="ltr"
                              >
                                {formatSarFromHalala(m.basePriceHalala)}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Metrics Strip */}
                        <div className="grid grid-cols-3 border-y border-[#ECE5DA] text-center text-[11px] dark:border-[#322B25]">
                          <div className="p-2">
                            <div className={mutedText}>الألوان المتوافقة</div>
                            <div className="font-mono font-bold" dir="ltr">
                              {compatCount} / {draft.finishes.filter((f) => f.status === "ACTIVE").length}
                            </div>
                          </div>
                          <div className="border-x border-[#ECE5DA] p-2 dark:border-[#322B25]">
                            <div className={mutedText}>قواعد BOM</div>
                            <div className="font-mono font-bold" dir="ltr">
                              {perms.canViewBomAndRouting ? bomCount : "—"}
                            </div>
                          </div>
                          <div className="p-2">
                            <div className={mutedText}>مسار التصنيع</div>
                            <div
                              className={`font-bold ${
                                !rtVal || rtVal.isValid
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600"
                              }`}
                            >
                              {perms.canViewBomAndRouting
                                ? rtVal?.isValid
                                  ? "5 محطات + QC"
                                  : "مسار غير صالح!"
                                : "قياسي"}
                            </div>
                          </div>
                        </div>

                        {/* Routing Mini Chain */}
                        {perms.canViewBomAndRouting && routing && (
                          <div className="px-4 py-2 text-[10px]">
                            <div className="flex flex-wrap items-center gap-1">
                              {[...routing.stations]
                                .sort((a, b) => a.order - b.order)
                                .map((st, sIdx) => (
                                  <React.Fragment key={st.stationCode}>
                                    <span
                                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                                        rtVal?.violatingStations.includes(st.stationCode)
                                          ? "bg-rose-100 text-rose-800"
                                          : "bg-[#F2EDE6] text-[#4A4139] dark:bg-[#2A241F] dark:text-[#D5C9BA]"
                                      }`}
                                    >
                                      {st.order}. {STATION_META_BY_CODE[st.stationCode].shortNameAr}
                                    </span>
                                    {sIdx < routing.stations.length - 1 && (
                                      <span className={mutedText}>←</span>
                                    )}
                                  </React.Fragment>
                                ))}
                              <span className="rounded-md bg-[#0E6B4E]/15 px-1.5 py-0.5 font-bold text-[#0E6B4E] dark:text-emerald-300">
                                + جودة (مستقل)
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Card Actions */}
                        <div className="mt-auto flex flex-wrap items-center gap-1.5 border-t border-[#ECE5DA] px-4 py-3 text-xs dark:border-[#322B25]">
                          <button
                            type="button"
                            onClick={() =>
                              setModelDrawer({
                                open: true,
                                model: m,
                                isNew: false,
                                tab: "details",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-xl bg-[#171412] px-3 py-1.5 font-bold text-white hover:bg-[#2C2723] dark:bg-[#D19A5E] dark:text-[#171412]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>{perms.canEditDraft ? "تحرير الموديل" : "عرض التفاصيل"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSandboxModelCode(m.code);
                              setSandboxOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#DFD5C6] px-2.5 py-1.5 font-bold hover:bg-[#F5EFE6] dark:border-[#3A332C]"
                          >
                            <Eye className="h-3 w-3" />
                            <span>معاينة</span>
                          </button>

                          {perms.canViewBomAndRouting && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setModelDrawer({
                                    open: true,
                                    model: m,
                                    isNew: false,
                                    tab: "routing",
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD5C6] px-2.5 py-1.5 font-bold hover:bg-[#F5EFE6] dark:border-[#3A332C]"
                              >
                                <Workflow className="h-3 w-3" />
                                <span>المسار</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setModelDrawer({
                                    open: true,
                                    model: m,
                                    isNew: false,
                                    tab: "bom",
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD5C6] px-2.5 py-1.5 font-bold hover:bg-[#F5EFE6] dark:border-[#3A332C]"
                              >
                                <Layers className="h-3 w-3" />
                                <span>BOM</span>
                              </button>
                            </>
                          )}

                          {perms.canEditDraft && (
                            <>
                              <button
                                type="button"
                                title="نسخ تعريف الموديل برمز جديد"
                                onClick={() =>
                                  setModelDrawer({
                                    open: true,
                                    isNew: true,
                                    cloneFromModelCode: m.code,
                                    tab: "details",
                                    model: {
                                      ...structuredClone(m),
                                      id: `MOD-${Date.now().toString(36).toUpperCase()}`,
                                      code: `${m.code}-PLUS`,
                                      nameAr: `${m.nameAr} (نسخة جديدة)`,
                                      status: "ACTIVE",
                                      definitionVersion: "MOD-V1",
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-[#DFD5C6] px-2.5 py-1.5 font-bold hover:bg-[#F5EFE6] dark:border-[#3A332C]"
                              >
                                <Copy className="h-3 w-3" />
                                <span>نسخ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setArchiveModal({
                                    open: true,
                                    entityType: "MODEL",
                                    entityId: m.id,
                                    entityCode: m.code,
                                    entityLabelAr: `موديل ${m.nameAr}`,
                                    targetStatus:
                                      m.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                                    dependentsCount: bomCount,
                                    dependentsWarningAr:
                                      m.status === "ACTIVE"
                                        ? "أرشفة الموديل ستوقفه عن الظهور في الطلبات الجديدة بعد النشر دون التأثير على الطلبات التاريخية."
                                        : null,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-2.5 py-1.5 font-bold text-amber-900 hover:bg-amber-100"
                              >
                                <Archive className="h-3 w-3" />
                                <span>{m.status === "ACTIVE" ? "أرشفة" : "تنشيط"}</span>
                              </button>
                            </>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* ================================================================= */}
                {/* PROMINENT MODEL × FINISH COMPATIBILITY MATRIX (DESKTOP + MOBILE)  */}
                {/* ================================================================= */}
                <section
                  id="compatibility-matrix"
                  className={`rounded-3xl border p-5 shadow-xs ${cardBg}`}
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h2 className="font-display text-lg font-black">
                        مصفوفة التوافق بين الموديلات والألوان (Model × Finish Matrix)
                      </h2>
                      <p className={`mt-0.5 text-xs ${mutedText}`}>
                        انقر على أي خلية لتعديل التوافق الفني في المسودة (مع التمييز الكامل بين <strong>التوافق الفني</strong> و<strong>توفر المخزون من شاشة 14</strong>). القاعدة المرجعية: <strong>GLASS-S غير متوافق فنياً مع جوز داكن</strong>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-900">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        متوافق ومتوفر
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        متوافق — مخزون منخفض
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-400 bg-rose-50 px-2.5 py-1 text-rose-900">
                        <AlertOctagon className="h-3.5 w-3.5 text-rose-600" />
                        غير متوافق فنياً
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-stone-100 px-2.5 py-1 text-stone-700">
                        <Archive className="h-3.5 w-3.5" />
                        مؤرشف
                      </span>
                    </div>
                  </div>

                  {/* Desktop & Tablet Full Interactive Matrix (md+) */}
                  <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-[#E5DDD1] md:block dark:border-[#352E28]">
                    <table className="w-full min-w-[740px] border-collapse text-center text-xs">
                      <thead>
                        <tr className={darkMode ? "bg-[#171412]" : "bg-[#F6F2EB]"}>
                          <th className="w-48 border-b border-l border-[#E5DDD1] px-4 py-3 text-right font-bold dark:border-[#352E28]">
                            الموديل \ اللون
                          </th>
                          {draft.finishes.map((fin) => {
                            const colHover = hoveredMatrixCoord?.finishCode === fin.code;
                            return (
                              <th
                                key={fin.id}
                                className={`border-b border-l border-[#E5DDD1] px-3 py-3 transition dark:border-[#352E28] ${
                                  colHover ? "bg-[#B87A3D]/15" : ""
                                }`}
                              >
                                <div className="flex flex-col items-center gap-1">
                                  <span
                                    className="h-5 w-10 rounded-md border border-black/15 shadow-2xs"
                                    style={{ backgroundColor: fin.baseHex }}
                                  />
                                  <span className="font-bold">{fin.nameAr}</span>
                                  <span className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                                    {fin.sku}
                                  </span>
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody>
                        {draft.models.map((mod) => {
                          const rowHover = hoveredMatrixCoord?.modelCode === mod.code;
                          return (
                            <tr
                              key={mod.id}
                              className={rowHover ? "bg-[#B87A3D]/5" : ""}
                            >
                              <th
                                scope="row"
                                className={`border-b border-l border-[#E5DDD1] px-4 py-3 text-right dark:border-[#352E28] ${
                                  rowHover ? "bg-[#B87A3D]/15" : ""
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <div className="font-bold">{mod.nameAr}</div>
                                    <div className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                                      {mod.code}
                                    </div>
                                  </div>
                                  {mod.status === "ARCHIVED" && (
                                    <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] text-stone-700">
                                      مؤرشف
                                    </span>
                                  )}
                                </div>
                              </th>
                              {draft.finishes.map((fin) => {
                                const cell = cellByPair.get(`${mod.code}::${fin.code}`);
                                if (!cell) return <td key={fin.id} />;
                                const stateCls =
                                  cell.visualState === "COMPATIBLE_AVAILABLE"
                                    ? "bg-emerald-50 text-emerald-950 hover:bg-emerald-100 dark:bg-emerald-950/35 dark:text-emerald-200"
                                    : cell.visualState === "COMPATIBLE_UNAVAILABLE_STOCK"
                                      ? "bg-amber-50 text-amber-950 hover:bg-amber-100 dark:bg-amber-950/35 dark:text-amber-200"
                                      : cell.visualState === "INCOMPATIBLE_TECHNICAL"
                                        ? "bg-rose-50 text-rose-950 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-200"
                                        : "bg-stone-100 text-stone-600 dark:bg-stone-900 dark:text-stone-400";

                                return (
                                  <td
                                    key={fin.id}
                                    className="border-b border-l border-[#E5DDD1] p-1.5 dark:border-[#352E28]"
                                  >
                                    <button
                                      type="button"
                                      onMouseEnter={() =>
                                        setHoveredMatrixCoord({
                                          modelCode: mod.code,
                                          finishCode: fin.code,
                                        })
                                      }
                                      onMouseLeave={() => setHoveredMatrixCoord(null)}
                                      onFocus={() =>
                                        setHoveredMatrixCoord({
                                          modelCode: mod.code,
                                          finishCode: fin.code,
                                        })
                                      }
                                      onClick={() => setCompatCellModal(cell)}
                                      title={`${mod.nameAr} × ${fin.nameAr}: ${cell.stateLabelAr}`}
                                      aria-label={`خلية توافق ${mod.code} مع ${fin.nameAr}: ${cell.stateLabelAr}`}
                                      className={`relative flex w-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2.5 text-[11px] font-bold transition focus:outline-none focus:ring-2 focus:ring-[#0E6B4E] ${stateCls}`}
                                    >
                                      {cell.isDraftModified && (
                                        <span className="absolute left-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500" title="معدّل في المسودة" />
                                      )}
                                      {cell.visualState === "COMPATIBLE_AVAILABLE" && (
                                        <>
                                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                          <span>متوافق ومتوفر</span>
                                        </>
                                      )}
                                      {cell.visualState === "COMPATIBLE_UNAVAILABLE_STOCK" && (
                                        <>
                                          <AlertTriangle className="h-4 w-4 text-amber-600" />
                                          <span>متوافق (مخزون منخفض)</span>
                                        </>
                                      )}
                                      {cell.visualState === "INCOMPATIBLE_TECHNICAL" && (
                                        <>
                                          <AlertOctagon className="h-4 w-4 text-rose-600" />
                                          <span>غير متوافق فنياً</span>
                                        </>
                                      )}
                                      {cell.visualState === "ARCHIVED_OR_UNPUBLISHED" && (
                                        <>
                                          <Archive className="h-4 w-4" />
                                          <span>مؤرشف</span>
                                        </>
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile-Ergonomic Compatibility Matrix (< md — 390px zero-squish requirement!) */}
                  <div className="mt-4 space-y-3 md:hidden">
                    <div>
                      <label className="mb-1 block text-xs font-bold">اختر الموديل لعرض توافق ألوانه:</label>
                      <select
                        value={mobileCompatModel}
                        onChange={(e) => setMobileCompatModel(e.target.value)}
                        className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${
                          darkMode
                            ? "border-[#3A332C] bg-[#151311]"
                            : "border-[#DFD5C6] bg-[#FAF8F5]"
                        }`}
                      >
                        {draft.models.map((m) => (
                          <option key={m.id} value={m.code}>
                            {m.code} — {m.nameAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-2">
                      {draft.finishes.map((fin) => {
                        const cell = cellByPair.get(`${mobileCompatModel}::${fin.code}`);
                        if (!cell) return null;
                        return (
                          <button
                            key={fin.id}
                            type="button"
                            onClick={() => setCompatCellModal(cell)}
                            className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E5DDD1] bg-[#FCFBF8] p-3 text-right dark:border-[#38312A] dark:bg-[#171412]"
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className="h-8 w-8 shrink-0 rounded-lg border border-black/15"
                                style={{ backgroundColor: fin.baseHex }}
                              />
                              <div>
                                <div className="text-xs font-bold">{fin.nameAr}</div>
                                <div className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                                  {fin.sku}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                cell.visualState === "COMPATIBLE_AVAILABLE"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : cell.visualState === "COMPATIBLE_UNAVAILABLE_STOCK"
                                    ? "bg-amber-100 text-amber-900"
                                    : cell.visualState === "INCOMPATIBLE_TECHNICAL"
                                      ? "bg-rose-100 text-rose-900"
                                      : "bg-stone-200 text-stone-700"
                              }`}
                            >
                              {cell.stateLabelAr}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* ================================================================= */}
                {/* IMMUTABLE APPROVED HISTORICAL ORDER SNAPSHOTS (SCENARIO 19 PROOF) */}
                {/* ================================================================= */}
                {!workspace.restrictedExternalRole &&
                  workspace.approvedOrderSnapshots.length > 0 && (
                    <section className={`rounded-3xl border p-5 shadow-xs ${cardBg}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="flex items-center gap-2 font-display text-base font-black">
                            <Lock className="h-4 w-4 text-[#0E6B4E]" />
                            <span>حماية لقطات الطلبات المعتمدة السابقة (عدم الأثر الرجعي)</span>
                          </h2>
                          <p className={`mt-0.5 text-xs ${mutedText}`}>
                            عند تغيير سعر موديل أو قاعدة BOM أو مسار تصنيع ونشر إصدار جديد، تظل الطلبات المعتمدة أدناه مجمّدة بلقطاتها الأصلية (التعديل يتم فقط عبر شاشة المراجعات <Link href="/revisions" className="font-bold text-[#0E6B4E] underline">08-revision</Link>).
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {workspace.approvedOrderSnapshots.map((ord) => (
                          <div
                            key={ord.orderCode}
                            className="rounded-2xl border border-[#E5DDD1] bg-[#FAF7F2] p-4 text-xs dark:border-[#38312A] dark:bg-[#171412]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <Link
                                  href={`/orders/${ord.orderCode}`}
                                  className="font-mono text-sm font-black text-[#0E6B4E] hover:underline dark:text-emerald-400"
                                  dir="ltr"
                                >
                                  {ord.orderCode}
                                </Link>
                                <span className="rounded-md bg-[#171412] px-2 py-0.5 font-mono text-[10px] font-bold text-white" dir="ltr">
                                  {ord.catalogVersion}
                                </span>
                                <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-900" dir="ltr">
                                  {ord.specVersion}
                                </span>
                              </div>
                              <span className="font-mono text-sm font-black" dir="ltr">
                                {formatSarFromHalala(ord.frozenOrderGrandTotalHalala)}
                              </span>
                            </div>
                            <div className="mt-1.5 font-bold">{ord.customerName}</div>
                            <div className={`mt-1 text-[11px] ${mutedText}`}>
                              الموديل: <strong>{ord.modelNameAr}</strong> · العدد:{" "}
                              <strong className="font-mono" dir="ltr">{ord.doorCount}</strong> باب · السعر الأساسي المجمّد:{" "}
                              <strong className="font-mono text-[#0E6B4E] dark:text-emerald-400" dir="ltr">
                                {formatSarFromHalala(ord.frozenBasePriceHalala)}
                              </strong>
                            </div>
                            <div className={`mt-1 text-[11px] ${mutedText}`}>
                              BOM المجمّد: {ord.frozenBomSummaryAr}
                            </div>
                            <div className={`mt-1 text-[11px] ${mutedText}`}>
                              المسار المجمّد ({ord.routingVersion}): {ord.frozenRoutingSequenceAr}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
              </div>
            )}

            {/* ===================================================================== */}
            {/* TAB 2: FINISHES & DECORATIVE FILMS (WITH LIVE SCREEN 14 STOCK!)       */}
            {/* ===================================================================== */}
            {activeTab === "finishes" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredFinishes.map((fin) => {
                  const stockAvail = computeFinishStockAvailability(
                    fin,
                    workspace.liveInventoryByMaterialId
                  );
                  const compatModelsCount = draft.models.filter(
                    (m) =>
                      m.status === "ACTIVE" &&
                      (cellByPair.get(`${m.code}::${fin.code}`)?.technicalCompatible ?? true)
                  ).length;

                  return (
                    <article
                      key={fin.id}
                      className={`flex flex-col overflow-hidden rounded-3xl border shadow-xs ${
                        fin.status === "ARCHIVED" ? "opacity-75" : ""
                      } ${cardBg}`}
                    >
                      <div className="relative h-32 w-full overflow-hidden">
                        {fin.customImageDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={fin.customImageDataUrl}
                            alt={fin.nameAr}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FilmSwatchSvg
                            pattern={fin.visualPattern}
                            finishNameAr={fin.nameAr}
                            finishSku={fin.sku}
                            className="h-32 w-full"
                          />
                        )}
                        <div className="absolute right-3 top-3 flex flex-wrap gap-1.5">
                          <span
                            className="rounded-lg bg-black/75 px-2 py-0.5 font-mono text-[11px] font-bold text-white backdrop-blur-xs"
                            dir="ltr"
                          >
                            {fin.sku}
                          </span>
                          {diffCodeSet.has(fin.sku) && (
                            <span className="rounded-lg bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                              معدّل بالمسودة
                            </span>
                          )}
                        </div>
                        <span
                          className={`absolute bottom-3 left-3 rounded-lg px-2.5 py-1 font-mono text-xs font-black shadow-sm ${
                            fin.priceDeltaHalala === 0
                              ? "bg-white/90 text-[#171412]"
                              : "bg-[#0E6B4E] text-white"
                          }`}
                          dir="ltr"
                        >
                          {formatSignedSarDeltaFromHalala(fin.priceDeltaHalala)}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col p-4 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="font-display text-base font-black">{fin.nameAr}</h3>
                            <p className={`text-[11px] ${mutedText}`}>{fin.finishTypeAr}</p>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              fin.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {fin.status === "ACTIVE" ? "نشط" : "مؤرشف"}
                          </span>
                        </div>

                        <p className={`mt-2 line-clamp-2 ${mutedText}`}>{fin.descriptionAr}</p>

                        {/* Linked Material & Live Inventory Read-Only Status */}
                        {!workspace.restrictedExternalRole && (
                          <div className="mt-3 rounded-2xl border border-[#ECE5DA] bg-[#FAF7F2] p-3 dark:border-[#342D27] dark:bg-[#161311]">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className={mutedText}>المادة المخزنية:</span>
                              <Link
                                href={`/inventory?tab=films&materialId=${fin.linkedMaterialId}`}
                                className="font-mono font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
                                dir="ltr"
                              >
                                {fin.linkedMaterialId}
                              </Link>
                            </div>
                            <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded-lg bg-white p-1.5 dark:bg-[#211D1A]">
                                <div className={`text-[9px] ${mutedText}`}>الفعلي</div>
                                <div className="font-mono text-xs font-black" dir="ltr">
                                  {stockAvail.onHand}
                                </div>
                              </div>
                              <div className="rounded-lg bg-white p-1.5 dark:bg-[#211D1A]">
                                <div className={`text-[9px] ${mutedText}`}>المتاح</div>
                                <div
                                  className={`font-mono text-xs font-black ${
                                    stockAvail.availableForNewOrders
                                      ? "text-[#0E6B4E]"
                                      : "text-rose-600"
                                  }`}
                                  dir="ltr"
                                >
                                  {stockAvail.available}
                                </div>
                              </div>
                              <div className="rounded-lg bg-white p-1.5 dark:bg-[#211D1A]">
                                <div className={`text-[9px] ${mutedText}`}>حد الإتاحة</div>
                                <div className="font-mono text-xs font-black text-[#B87A3D]" dir="ltr">
                                  {stockAvail.threshold} م²
                                </div>
                              </div>
                            </div>
                            <div
                              className={`mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                                stockAvail.availableForNewOrders
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-amber-100 text-amber-950"
                              }`}
                            >
                              {stockAvail.statusLabelAr}
                            </div>
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between text-[11px]">
                          <span className={mutedText}>الموديلات المتوافقة فنياً:</span>
                          <span className="font-mono font-bold" dir="ltr">
                            {compatModelsCount} / {draft.models.filter((m) => m.status === "ACTIVE").length}
                          </span>
                        </div>

                        {perms.canEditDraft && (
                          <div className="mt-3 flex items-center gap-2 border-t border-[#ECE5DA] pt-3 dark:border-[#342D27]">
                            <button
                              type="button"
                              onClick={() =>
                                setFinishModal({ open: true, item: fin, isNew: false })
                              }
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#171412] px-3 py-2 font-bold text-white hover:bg-[#2B2622] dark:bg-[#D19A5E] dark:text-[#171412]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              <span>تحرير اللون وحد الإتاحة</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setArchiveModal({
                                  open: true,
                                  entityType: "FINISH",
                                  entityId: fin.id,
                                  entityCode: fin.sku,
                                  entityLabelAr: `لون ${fin.nameAr}`,
                                  targetStatus:
                                    fin.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                                  dependentsCount: compatModelsCount,
                                  dependentsWarningAr:
                                    fin.status === "ACTIVE"
                                      ? "أرشفة اللون ستوقفه عن الظهور في التكوينات الجديدة حتى لو كانت خلايا توافقه مفعلة."
                                      : null,
                                })
                              }
                              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900"
                            >
                              {fin.status === "ACTIVE" ? "أرشفة" : "تنشيط"}
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* ===================================================================== */}
            {/* TAB 3: LOCKS & HARDWARE OPTIONS                                       */}
            {/* ===================================================================== */}
            {activeTab === "locks" && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredLocks.map((l) => (
                  <article
                    key={l.id}
                    className={`flex flex-col rounded-3xl border p-5 shadow-xs ${
                      l.status === "ARCHIVED" ? "opacity-75" : ""
                    } ${cardBg}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#B87A3D]/15 text-[#8F5924] dark:text-[#E2B078]">
                          <KeyRound className="h-6 w-6" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-black" dir="ltr">
                              {l.code}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                l.status === "ACTIVE"
                                  ? "bg-emerald-100 text-emerald-900"
                                  : "bg-stone-200 text-stone-700"
                              }`}
                            >
                              {l.status === "ACTIVE" ? "نشط" : "مؤرشف"}
                            </span>
                            {diffCodeSet.has(l.code) && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                معدّل بالمسودة
                              </span>
                            )}
                          </div>
                          <h3 className="mt-0.5 font-display text-base font-black">{l.nameAr}</h3>
                          <div className={`text-[11px] ${mutedText}`}>{l.lockTypeAr}</div>
                        </div>
                      </div>
                      <span
                        className="rounded-xl bg-[#0E6B4E]/15 px-2.5 py-1 font-mono text-xs font-black text-[#0E6B4E] dark:text-emerald-300"
                        dir="ltr"
                      >
                        {formatSignedSarDeltaFromHalala(l.priceDeltaHalala)}
                      </span>
                    </div>

                    <p className={`mt-3 text-xs ${mutedText}`}>{l.descriptionAr}</p>

                    <div className="mt-3 space-y-1.5 rounded-2xl bg-[#FAF7F2] p-3 text-xs dark:bg-[#161311]">
                      <div className="flex justify-between">
                        <span className={mutedText}>مادة BOM المرتبطة:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {l.linkedMaterialId}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className={mutedText}>الموديلات المتوافقة:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {l.compatibleModelCodes.join(", ")}
                        </span>
                      </div>
                    </div>

                    {perms.canEditDraft && (
                      <div className="mt-auto flex items-center gap-2 pt-4 text-xs">
                        <button
                          type="button"
                          onClick={() => setLockModal({ open: true, item: l, isNew: false })}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#171412] px-3 py-2 font-bold text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>تحرير القفل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setArchiveModal({
                              open: true,
                              entityType: "LOCK",
                              entityId: l.id,
                              entityCode: l.code,
                              entityLabelAr: `قفل ${l.nameAr}`,
                              targetStatus: l.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                              dependentsCount: l.compatibleModelCodes.length,
                              dependentsWarningAr:
                                "الأرشفة تزيل القفل من خيارات الطلبات الجديدة فقط دون المساس بالطلبات التاريخية.",
                            })
                          }
                          className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900"
                        >
                          {l.status === "ACTIVE" ? "أرشفة" : "تنشيط"}
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            {/* ===================================================================== */}
            {/* TAB 4: FRAMES, JAMBS & ARCHITRAVES                                    */}
            {/* ===================================================================== */}
            {activeTab === "frames_trims" && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filteredFrames.map((ft) => (
                  <article
                    key={ft.id}
                    className={`flex flex-col rounded-3xl border p-5 shadow-xs ${
                      ft.status === "ARCHIVED" ? "opacity-75" : ""
                    } ${cardBg}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <FrameTrimSchematicSvg
                          itemKind={ft.itemKind}
                          isWide={ft.code === "FRM-WIDE"}
                        />
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-xs font-black" dir="ltr">
                              {ft.code}
                            </span>
                            <span className="rounded-md bg-[#B87A3D]/15 px-2 py-0.5 text-[10px] font-bold text-[#8F5924] dark:text-[#E2B078]">
                              {ft.itemKind === "FRAME" ? "حلق" : "برواز"}
                            </span>
                          </div>
                          <h3 className="mt-0.5 font-display text-base font-black">{ft.nameAr}</h3>
                        </div>
                      </div>
                      <span
                        className="rounded-xl bg-[#0E6B4E]/15 px-2.5 py-1 font-mono text-xs font-black text-[#0E6B4E] dark:text-emerald-300"
                        dir="ltr"
                      >
                        {formatSignedSarDeltaFromHalala(ft.priceDeltaHalala)}
                      </span>
                    </div>

                    <p className={`mt-3 text-xs ${mutedText}`}>{ft.descriptionAr}</p>

                    <div className="mt-3 space-y-1.5 rounded-2xl bg-[#FAF7F2] p-3 text-xs dark:bg-[#161311]">
                      <div className="flex justify-between">
                        <span className={mutedText}>نطاق سماكة الجدار:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {ft.minWallThicknessMm}–{ft.maxWallThicknessMm} mm
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className={mutedText}>المادة المرتبطة:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {ft.linkedMaterialId ?? "بدون مادة"}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className={mutedText}>الكمية المرجعية للباب:</span>
                        <span className="font-mono font-bold" dir="ltr">
                          {ft.piecesPerDoorHint} قطعة/طقم
                        </span>
                      </div>
                    </div>

                    {perms.canEditDraft && (
                      <div className="mt-auto flex items-center gap-2 pt-4 text-xs">
                        <button
                          type="button"
                          onClick={() => setFrameModal({ open: true, item: ft, isNew: false })}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#171412] px-3 py-2 font-bold text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>تحرير المكون</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setArchiveModal({
                              open: true,
                              entityType: "FRAME_TRIM",
                              entityId: ft.id,
                              entityCode: ft.code,
                              entityLabelAr: ft.nameAr,
                              targetStatus: ft.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                              dependentsCount: ft.compatibleModelCodes.length,
                              dependentsWarningAr:
                                "أرشفة خيار الحلق/البرواز توقفه للطلبات الجديدة دون التأثير على الطلبات السابقة.",
                            })
                          }
                          className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 font-bold text-amber-900"
                        >
                          {ft.status === "ACTIVE" ? "أرشفة" : "تنشيط"}
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            {/* ===================================================================== */}
            {/* TAB 5: MATERIAL MASTER DATA (STRICTLY SEPARATED FROM SCREEN 14 STOCK) */}
            {/* ===================================================================== */}
            {activeTab === "materials" && perms.canViewBomAndRouting && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-sky-300 bg-sky-50/80 p-4 text-xs text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <strong>الفرق بين شاشة الكتالوج (16) وشاشة المخزون (14):</strong> هذه الشاشة تدير <strong>تعريف المادة</strong> (الرمز، التصنيف، الوحدة، الهالك الافتراضي، التبعيات) فقط. أما الرصيد الفعلي، الحجوزات، التوريد، الجرد، وأوامر الصرف فتُدار حصراً في{" "}
                      <Link href="/inventory" className="font-bold underline">
                        شاشة المخزون والمواد (14-inventory)
                      </Link>
                      .
                    </div>
                  </div>
                </div>

                {/* Desktop Table */}
                <div className={`hidden overflow-x-auto rounded-3xl border shadow-xs md:block ${cardBg}`}>
                  <table className="w-full min-w-[820px] border-collapse text-right text-xs">
                    <thead>
                      <tr className={darkMode ? "bg-[#171412] text-[#BDB2A4]" : "bg-[#F6F2EB] text-[#5C534B]"}>
                        <th className="px-4 py-3 font-bold">رمز المادة والاسم</th>
                        <th className="px-3 py-3 font-bold">التصنيف</th>
                        <th className="px-3 py-3 font-bold">الوحدة</th>
                        <th className="px-3 py-3 font-bold">الهالك الافتراضي</th>
                        <th className="px-3 py-3 font-bold">الارتباطات (BOM/خيارات)</th>
                        <th className="px-3 py-3 font-bold">مرجع المخزون (14)</th>
                        <th className="px-3 py-3 font-bold">الحالة</th>
                        <th className="px-4 py-3 font-bold">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECE5DA] dark:divide-[#322B25]">
                      {filteredMaterials.map((mat) => {
                        const deps = getMaterialDependencies(draft, mat.id);
                        const inv = workspace.liveInventoryByMaterialId[mat.id];
                        return (
                          <tr
                            key={mat.id}
                            className={`hover:bg-[#FAF6F0]/70 dark:hover:bg-white/5 ${
                              mat.status === "ARCHIVED" ? "opacity-65" : ""
                            }`}
                          >
                            <td className="px-4 py-3">
                              <div className="font-bold">{mat.nameAr}</div>
                              <div className={`font-mono text-[11px] ${mutedText}`} dir="ltr">
                                {mat.code}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              {MATERIAL_CATEGORY_LABELS_AR[mat.category]}
                            </td>
                            <td className="px-3 py-3 font-bold">{mat.unit}</td>
                            <td className="px-3 py-3 font-mono font-bold" dir="ltr">
                              {Math.round(mat.defaultWasteRate * 100)}%
                            </td>
                            <td className="px-3 py-3">
                              <span className="rounded-lg bg-[#0E6B4E]/10 px-2 py-0.5 font-mono font-bold text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                                {deps.bomRules.length} BOM · {deps.finishes.length + deps.locks.length + deps.framesAndTrims.length} خيارات
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              {inv ? (
                                <Link
                                  href={`/inventory?materialId=${mat.id}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 font-mono text-[11px] font-bold text-emerald-900 hover:underline"
                                  dir="ltr"
                                >
                                  Avail: {inv.available}
                                </Link>
                              ) : (
                                <span className={mutedText}>تعريف كتالوج</span>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  mat.status === "ACTIVE"
                                    ? "bg-emerald-100 text-emerald-900"
                                    : "bg-stone-200 text-stone-700"
                                }`}
                              >
                                {mat.status === "ACTIVE" ? "نشطة" : "مؤرشفة"}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setMaterialModal({ open: true, item: mat, isNew: false })
                                  }
                                  className="rounded-lg border border-[#DFD5C6] px-2.5 py-1 font-bold hover:bg-[#F5EFE6] dark:border-[#3A332C]"
                                >
                                  {perms.canEditDraft ? "تحرير / تبعيات" : "تفاصيل"}
                                </button>
                                {perms.canEditDraft && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setArchiveModal({
                                        open: true,
                                        entityType: "MATERIAL",
                                        entityId: mat.id,
                                        entityCode: mat.code,
                                        entityLabelAr: `مادة ${mat.nameAr}`,
                                        targetStatus:
                                          mat.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                                        dependentsCount: deps.totalActiveDependents,
                                        dependentsWarningAr:
                                          deps.totalActiveDependents > 0
                                            ? `هذه المادة مستخدمة حالياً في ${deps.bomRules.length} قاعدة BOM نشطة و ${deps.finishes.length + deps.locks.length + deps.framesAndTrims.length} خيارات. ستُحفظ الأرشفة في المسودة لكن سيمنع النظام نشر الإصدار حتى تعالج التبعيات!`
                                            : null,
                                      })
                                    }
                                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-900"
                                  >
                                    {mat.status === "ACTIVE" ? "أرشفة" : "تنشيط"}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards for Materials (390px zero-overflow!) */}
                <div className="space-y-3 md:hidden">
                  {filteredMaterials.map((mat) => {
                    const deps = getMaterialDependencies(draft, mat.id);
                    return (
                      <div key={mat.id} className={`rounded-2xl border p-4 text-xs ${cardBg}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold">{mat.nameAr}</div>
                            <div className={`font-mono text-[11px] ${mutedText}`} dir="ltr">
                              {mat.code} · {mat.unit} · هالك {Math.round(mat.defaultWasteRate * 100)}%
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              mat.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-900"
                                : "bg-stone-200 text-stone-700"
                            }`}
                          >
                            {mat.status === "ACTIVE" ? "نشطة" : "مؤرشفة"}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px]">
                          <span className={mutedText}>التبعيات النشطة: {deps.totalActiveDependents}</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setMaterialModal({ open: true, item: mat, isNew: false })
                              }
                              className="rounded-lg border border-[#DFD5C6] px-2.5 py-1 font-bold"
                            >
                              تفاصيل
                            </button>
                            {perms.canEditDraft && (
                              <button
                                type="button"
                                onClick={() =>
                                  setArchiveModal({
                                    open: true,
                                    entityType: "MATERIAL",
                                    entityId: mat.id,
                                    entityCode: mat.code,
                                    entityLabelAr: `مادة ${mat.nameAr}`,
                                    targetStatus:
                                      mat.status === "ACTIVE" ? "ARCHIVED" : "ACTIVE",
                                    dependentsCount: deps.totalActiveDependents,
                                    dependentsWarningAr:
                                      deps.totalActiveDependents > 0
                                        ? "المادة مرتبطة بقواعد BOM نشطة — سيُمنع النشر قبل معالجة التبعيات."
                                        : null,
                                  })
                                }
                                className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-900"
                              >
                                {mat.status === "ACTIVE" ? "أرشفة" : "تنشيط"}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Footer Cross-Screen Integration Strip */}
            <footer
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-[11px] ${cardBg} ${mutedText}`}
            >
              <div>
                التكامل المباشر:
                <Link href="/configurator" className="mx-1.5 font-bold text-[#0E6B4E] hover:underline">
                  03 تكوين الأبواب
                </Link>
                ·
                <Link href="/approval" className="mx-1.5 font-bold text-[#0E6B4E] hover:underline">
                  07 الاعتماد و BOM
                </Link>
                ·
                <Link href="/revisions" className="mx-1.5 font-bold text-[#0E6B4E] hover:underline">
                  08 المراجعات ECM
                </Link>
                ·
                <Link href="/production-board" className="mx-1.5 font-bold text-[#0E6B4E] hover:underline">
                  10 لوحة الإنتاج
                </Link>
                ·
                <Link href="/inventory" className="mx-1.5 font-bold text-[#0E6B4E] hover:underline">
                  14 المخزون والمواد
                </Link>
              </div>
              <div className="flex items-center gap-3">
                <span>آخر تحديث للمسودة: {formatRiyadhDateTime(workspace.draftUpdatedAt)}</span>
                {perms.canEditDraft && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction({ action: "RESET_DEMO_DATA" })}
                    className="inline-flex items-center gap-1 font-bold text-[#8F5924] hover:underline dark:text-[#E2B078]"
                  >
                    <RefreshCcw className="h-3 w-3" />
                    <span>إعادة ضبط بيانات العرض</span>
                  </button>
                )}
              </div>
            </footer>
          </main>

      {/* ===================================================================== */}
      {/* DRAWERS & MODALS                                                      */}
      {/* ===================================================================== */}
      <CatalogModelStudioDrawer
        open={modelDrawer.open}
        initialTab={modelDrawer.tab}
        model={modelDrawer.model}
        isNewModel={modelDrawer.isNew}
        cloneSourceModelCode={modelDrawer.cloneFromModelCode}
        draftSnapshot={draft}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() =>
          setModelDrawer((prev) => ({ ...prev, open: false, model: null }))
        }
        onSaveModel={async (m, opts) => {
          const ok = await runAction({
            action: "UPSERT_MODEL",
            model: m,
            isNew: opts.isNew,
            cloneFromModelCode: opts.cloneFromModelCode,
            reasonAr: opts.reasonAr,
          });
          if (ok) {
            setModelDrawer((prev) => ({
              ...prev,
              model: m,
              isNew: false,
            }));
          }
        }}
        onSaveRouting={async (rt: CatalogRoutingDefinition, reasonAr?: string) => {
          await runAction({
            action: "UPDATE_MODEL_ROUTING",
            routing: rt,
            reasonAr,
          });
        }}
        onSaveBomRule={async (rule: CatalogBomRule, isNew: boolean) => {
          await runAction({
            action: "UPSERT_BOM_RULE",
            rule,
            isNew,
          });
        }}
        onDeleteBomRule={async (ruleId: string) => {
          await runAction({
            action: "DELETE_DRAFT_BOM_RULE",
            ruleId,
          });
        }}
      />

      <CatalogSandboxModal
        open={sandboxOpen}
        initialModelCode={sandboxModelCode}
        draftSnapshot={draft}
        publishedSnapshot={published}
        liveInventoryByMaterialId={workspace.liveInventoryByMaterialId}
        canViewBom={perms.canViewBomAndRouting}
        darkMode={darkMode}
        onClose={() => setSandboxOpen(false)}
      />

      <FinishEditorModal
        open={finishModal.open}
        finish={finishModal.item}
        isNew={finishModal.isNew}
        materials={draft.materials}
        liveInventoryByMaterialId={workspace.liveInventoryByMaterialId}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setFinishModal({ open: false, item: null, isNew: false })}
        onSave={async (finish, isNew, reasonAr) => {
          await runAction({ action: "UPSERT_FINISH", finish, isNew, reasonAr });
        }}
      />

      <LockEditorModal
        open={lockModal.open}
        lock={lockModal.item}
        isNew={lockModal.isNew}
        materials={draft.materials}
        models={draft.models}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setLockModal({ open: false, item: null, isNew: false })}
        onSave={async (lock, isNew) => {
          await runAction({ action: "UPSERT_LOCK", lock, isNew });
        }}
      />

      <FrameTrimEditorModal
        open={frameModal.open}
        item={frameModal.item}
        isNew={frameModal.isNew}
        materials={draft.materials}
        models={draft.models}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setFrameModal({ open: false, item: null, isNew: false })}
        onSave={async (item, isNew) => {
          await runAction({ action: "UPSERT_FRAME_TRIM", item, isNew });
        }}
      />

      <MaterialEditorModal
        open={materialModal.open}
        material={materialModal.item}
        isNew={materialModal.isNew}
        draftSnapshot={draft}
        liveInventory={
          materialModal.item
            ? (workspace.liveInventoryByMaterialId[materialModal.item.id] ?? null)
            : null
        }
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setMaterialModal({ open: false, item: null, isNew: false })}
        onSave={async (material, isNew, confirmUnitMigration) => {
          await runAction({
            action: "UPSERT_MATERIAL",
            material,
            isNew,
            confirmUnitMigration,
          });
        }}
      />

      <CompatibilityCellModal
        open={Boolean(compatCellModal)}
        cell={compatCellModal}
        modelNameAr={
          draft.models.find((m) => m.code === compatCellModal?.modelCode)?.nameAr ??
          compatCellModal?.modelCode ??
          ""
        }
        finishNameAr={
          draft.finishes.find((f) => f.code === compatCellModal?.finishCode)?.nameAr ??
          compatCellModal?.finishCode ??
          ""
        }
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setCompatCellModal(null)}
        onSave={async (p) => {
          await runAction({ action: "UPDATE_COMPATIBILITY_CELL", ...p });
        }}
      />

      {archiveModal && (
        <ArchiveConfirmModal
          open={archiveModal.open}
          entityLabelAr={archiveModal.entityLabelAr}
          entityCode={archiveModal.entityCode}
          targetStatus={archiveModal.targetStatus}
          dependentsCount={archiveModal.dependentsCount}
          dependentsWarningAr={archiveModal.dependentsWarningAr}
          busy={busy}
          darkMode={darkMode}
          onClose={() => setArchiveModal(null)}
          onConfirm={async (reasonAr) => {
            await runAction({
              action: "TOGGLE_ARCHIVE_ENTITY",
              entityType: archiveModal.entityType,
              entityId: archiveModal.entityId,
              targetStatus: archiveModal.targetStatus,
              reasonAr,
            });
          }}
        />
      )}

      <PublishReviewModal
        open={publishModalOpen}
        currentPublishedVersion={workspace.currentPublishedVersion}
        activeDraftCode={workspace.activeDraftCode}
        diff={diff}
        validationErrors={validationErrors}
        canPublish={perms.canPublishVersion}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setPublishModalOpen(false)}
        onPublish={async (summaryAr, idempotencyKey) => {
          await runAction({
            action: "PUBLISH_DRAFT",
            summaryAr,
            idempotencyKey,
          });
        }}
      />

      <VersionsAndAuditModal
        open={versionsModal.open}
        initialMode={versionsModal.mode}
        versions={workspace.versions}
        auditEvents={workspace.auditEvents}
        currentPublishedVersion={workspace.currentPublishedVersion}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setVersionsModal((prev) => ({ ...prev, open: false }))}
        onCreateDraftFromVersion={async (sourceVersionCode) => {
          await runAction({
            action: "CREATE_DRAFT_FROM_VERSION",
            sourceVersionCode,
          });
        }}
      />

      <ImportExportModal
        open={importExportOpen}
        currentPublishedVersion={workspace.currentPublishedVersion}
        publishedSnapshot={published}
        draftSnapshot={draft}
        versions={workspace.versions}
        auditEvents={workspace.auditEvents}
        canEdit={perms.canEditDraft}
        busy={busy}
        darkMode={darkMode}
        onClose={() => setImportExportOpen(false)}
        onApplyImport={async (rawJsonText) => {
          await runAction({
            action: "APPLY_IMPORTED_CATALOG",
            rawJsonText,
            confirmOverwriteDraft: true,
          });
        }}
      />

      {/* Fixed Bottom-Corner Toasts (ZERO Layout Shift!) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-md flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-bold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-400 bg-emerald-950 text-emerald-50"
                : "border-rose-400 bg-rose-950 text-rose-50"
            }`}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
