"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FlaskConical,
  Lock,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
} from "@/components/ui";
import {
  COLOR_SWATCH_META,
  PRODUCTION_STATIONS_ORDER,
} from "@/domain/production-board/config";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import type {
  DoorModelCode,
  ProductionStationCode,
} from "@/domain/production-board/types";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import {
  DEFECT_REASON_CATALOG,
  DEFECT_REASON_MAP,
  getReasonsForCheckType,
  QUALITY_ROLES,
  STATION_NAME_AR,
} from "@/domain/quality/config";
import {
  buildQualityExportPayload,
  buildReworkRouteSteps,
  computeOperationalSummary,
  computeQualityQueue,
  computeRecommendedReworkPlan,
  evaluateDoorQualityEligibility,
  validateReworkTargetAgainstDefects,
} from "@/domain/quality/engine";
import type {
  QualityChecklistItem,
  QualityChecklistType,
  QualityInspectionDto,
  QualityInspectionType,
  QualityRoleKey,
  QualityWorkspaceResponse,
} from "@/domain/quality/types";
import { DoorInspectionHistoryDrawer } from "./DoorInspectionHistoryDrawer";
import { InspectionSuccessOverlay } from "./InspectionSuccessOverlay";
import { QualityAnalyticsTab } from "./QualityAnalyticsTab";
import {
  QualityChecklistPanel,
  type LocalDefectDraft,
} from "./QualityChecklistPanel";
import { QualityDemoToolsDrawer } from "./QualityDemoToolsDrawer";
import { QualityDoorSpecCard } from "./QualityDoorSpecCard";
import { ReworkRouteVisualizer } from "./ReworkRouteVisualizer";

interface QualityWorkspaceClientProps {
  initialWorkspace: QualityWorkspaceResponse;
  initialDoorId?: string | null;
  initialOrderId?: string | null;
  initialTab?: "inspect" | "analytics";
}

interface ToastMsg {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

const LOCAL_DRAFT_STORAGE_KEY = "sindean_quality_defect_drafts_v1";

export function QualityWorkspaceClient({
  initialWorkspace,
  initialDoorId = null,
  initialOrderId = null,
  initialTab = "inspect",
}: QualityWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<QualityWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<QualityRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<"inspect" | "analytics">(
    initialTab
  );
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [tabletQueueDrawerOpen, setTabletQueueDrawerOpen] = useState(false);
  const [demoToolsOpen, setDemoToolsOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Deterministic live clock initialized from server generatedAt (zero hydration mismatch!)
  const [nowMs, setNowMs] = useState<number>(() => {
    const parsed = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(parsed) ? parsed : 1795400000000;
  });

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Queue filters (honors ?orderId= deep link cleanly!)
  const normalizedInitialOrderId = initialOrderId?.trim() || "";
  const [queueSegment, setQueueSegment] = useState<
    "waiting" | "hold" | "rework" | "ready" | "all_doors"
  >(() => {
    if (!normalizedInitialOrderId) return "waiting";
    const orderDoors = initialWorkspace.doors.filter(
      (d) => d.orderCode.toUpperCase() === normalizedInitialOrderId.toUpperCase()
    );
    if (orderDoors.some((d) => d.locationKind === "quality_queue")) return "waiting";
    if (orderDoors.some((d) => d.locationKind === "quality_hold")) return "hold";
    if (orderDoors.some((d) => d.isRework)) return "rework";
    return orderDoors.length > 0 ? "all_doors" : "waiting";
  });
  const [searchQuery, setSearchQuery] = useState(normalizedInitialOrderId);
  const [modelFilter, setModelFilter] = useState<DoorModelCode | "ALL">("ALL");
  const [typeFilter, setTypeFilter] = useState<QualityInspectionType | "ALL">(
    "ALL"
  );
  const [priorityOnly, setPriorityOnly] = useState(false);

  // Initial selected door: deep-link doorId OR orderId OR oldest FIFO door in quality_queue
  const initialQueue = useMemo(
    () =>
      computeQualityQueue(
        initialWorkspace.doors,
        initialWorkspace.inspections,
        Date.parse(initialWorkspace.generatedAt) || 1795400000000
      ),
    [initialWorkspace]
  );

  const [selectedDoorCode, setSelectedDoorCode] = useState<string | null>(() => {
    if (initialDoorId) {
      const found = initialWorkspace.doors.find(
        (d) => d.doorCode.toUpperCase() === initialDoorId.trim().toUpperCase()
      );
      if (found) return found.doorCode;
    }
    if (normalizedInitialOrderId) {
      const orderDoors = initialWorkspace.doors.filter(
        (d) => d.orderCode.toUpperCase() === normalizedInitialOrderId.toUpperCase()
      );
      const preferred =
        orderDoors.find((d) => d.locationKind === "quality_queue") ??
        orderDoors.find((d) => d.locationKind === "quality_hold") ??
        orderDoors.find((d) => d.isRework) ??
        orderDoors[0];
      if (preferred) return preferred.doorCode;
    }
    return initialQueue[0]?.door.doorCode ?? null;
  });

  // Live published defect reason catalog from Screen 17 (/rules) merged with canonical defaults
  const liveDefectCatalog = useMemo(
    () =>
      workspace.defectReasonCatalog && workspace.defectReasonCatalog.length > 0
        ? workspace.defectReasonCatalog
        : DEFECT_REASON_CATALOG,
    [workspace.defectReasonCatalog]
  );
  const liveDefectReasonMap = useMemo(
    () => ({
      ...DEFECT_REASON_MAP,
      ...Object.fromEntries(liveDefectCatalog.map((r) => [r.reasonCode, r])),
    }),
    [liveDefectCatalog]
  );
  const getLiveReasonsForCheckType = useCallback(
    (checkType: QualityChecklistType) => {
      const matched = liveDefectCatalog.filter((r) => r.checkType === checkType);
      return matched.length > 0 ? matched : getReasonsForCheckType(checkType);
    },
    [liveDefectCatalog]
  );

  // Per-inspection working checklist & defect drafts (preserved across door switches!)
  const [checklistByInspection, setChecklistByInspection] = useState<
    Record<string, QualityChecklistItem[]>
  >({});
  const [defectsByInspection, setDefectsByInspection] = useState<
    Record<string, LocalDefectDraft[]>
  >({});
  const [reworkTargetByInspection, setReworkTargetByInspection] = useState<
    Record<string, ProductionStationCode>
  >({});
  const [reworkReasonByInspection, setReworkReasonByInspection] = useState<
    Record<string, string>
  >({});
  const [overrideAcceptedByInspection, setOverrideAcceptedByInspection] =
    useState<Record<string, boolean>>({});
  const [summaryNoteByInspection, setSummaryNoteByInspection] = useState<
    Record<string, string>
  >({});

  // Hold resolution target override
  const [holdTargetOverride, setHoldTargetOverride] = useState<
    Record<string, ProductionStationCode>
  >({});

  // Success celebration modal
  const [passSuccessSummary, setPassSuccessSummary] = useState<{
    doorCode: string;
    orderCode: string;
    inspectionCode: string;
    inspectorName: string;
    completedAt: string;
    attemptNumber: number;
  } | null>(null);

  // Fixed toast notifications (zero layout shift!)
  const [toasts, setToasts] = useState<ToastMsg[]>([]);
  const notify = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  // Optional localStorage session draft persistence (without storing large binary photos!)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCAL_DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, LocalDefectDraft[]>;
        if (parsed && typeof parsed === "object") {
          setDefectsByInspection((prev) => ({ ...parsed, ...prev }));
        }
      }
    } catch {
      // Optional storage unavailable — continue gracefully in memory
    }
  }, []);

  const persistDefectDraftsSafe = useCallback(
    (nextMap: Record<string, LocalDefectDraft[]>) => {
      try {
        // Strip binary dataURLs before saving to localStorage (Section 20: never store large images in localStorage!)
        const lightMap: Record<string, LocalDefectDraft[]> = {};
        for (const [k, list] of Object.entries(nextMap)) {
          lightMap[k] = list.map((d) => ({ ...d, previewDataUrl: null }));
        }
        window.localStorage.setItem(
          LOCAL_DRAFT_STORAGE_KEY,
          JSON.stringify(lightMap)
        );
      } catch {
        // Ignore quota/storage errors
      }
    },
    []
  );

  const roleMeta = QUALITY_ROLES[role] ?? QUALITY_ROLES.production_manager;
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  const operationalSummary = useMemo(
    () =>
      computeOperationalSummary(
        workspace.doors,
        workspace.inspections,
        nowMs
      ),
    [workspace.doors, workspace.inspections, nowMs]
  );

  const qualityQueue = useMemo(
    () => computeQualityQueue(workspace.doors, workspace.inspections, nowMs),
    [workspace.doors, workspace.inspections, nowMs]
  );

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return qualityQueue.filter((entry) => {
      if (modelFilter !== "ALL" && entry.door.modelCode !== modelFilter)
        return false;
      if (typeFilter !== "ALL" && entry.inspectionType !== typeFilter)
        return false;
      if (priorityOnly && entry.priority === "normal") return false;
      if (q) {
        const hay =
          `${entry.door.doorCode} ${entry.door.orderCode} ${entry.door.customerName} ${entry.door.colorNameAr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [qualityQueue, searchQuery, modelFilter, typeFilter, priorityOnly]);

  const holdDoors = useMemo(
    () =>
      workspace.doors.filter(
        (d) => !d.delivered && d.locationKind === "quality_hold"
      ),
    [workspace.doors]
  );

  const reworkDoors = useMemo(
    () =>
      workspace.doors.filter(
        (d) =>
          !d.delivered &&
          d.isRework &&
          d.locationKind !== "ready" &&
          d.locationKind !== "quality_queue"
      ),
    [workspace.doors]
  );

  const readyDoors = useMemo(
    () =>
      workspace.doors.filter((d) => !d.delivered && d.locationKind === "ready"),
    [workspace.doors]
  );

  const selectedDoor = useMemo(
    () =>
      workspace.doors.find((d) => d.doorCode === selectedDoorCode) ?? null,
    [workspace.doors, selectedDoorCode]
  );

  const selectedDoorInspections = useMemo(
    () =>
      selectedDoor
        ? workspace.inspections.filter(
            (i) => i.doorCode === selectedDoor.doorCode
          )
        : [],
    [workspace.inspections, selectedDoor]
  );

  const selectedDoorReworkPlans = useMemo(
    () =>
      selectedDoor
        ? workspace.reworkPlans.filter(
            (p) => p.doorCode === selectedDoor.doorCode
          )
        : [],
    [workspace.reworkPlans, selectedDoor]
  );

  const eligibility = useMemo(
    () =>
      evaluateDoorQualityEligibility(selectedDoor, selectedDoorInspections),
    [selectedDoor, selectedDoorInspections]
  );

  const activeInspection: QualityInspectionDto | null = useMemo(
    () =>
      selectedDoorInspections.find((i) => i.status === "IN_PROGRESS") ?? null,
    [selectedDoorInspections]
  );

  const previousFailedInspection: QualityInspectionDto | null = useMemo(() => {
    return (
      selectedDoorInspections
        .filter((i) => i.status === "FAILED")
        .sort((a, b) => b.attemptNumber - a.attemptNumber)[0] ?? null
    );
  }, [selectedDoorInspections]);

  const previousCompletedReworkPlan = useMemo(() => {
    if (!previousFailedInspection) return null;
    return (
      selectedDoorReworkPlans.find(
        (p) =>
          p.reworkPlanCode === previousFailedInspection.linkedReworkPlanCode ||
          p.sourceInspectionCode === previousFailedInspection.inspectionCode
      ) ?? null
    );
  }, [previousFailedInspection, selectedDoorReworkPlans]);

  const holdProposedPlan = useMemo(() => {
    if (!selectedDoor || selectedDoor.locationKind !== "quality_hold")
      return null;
    return (
      selectedDoorReworkPlans.find(
        (p) => p.status === "PROPOSED" || p.status === "PENDING_REVIEW"
      ) ?? null
    );
  }, [selectedDoor, selectedDoorReworkPlans]);

  // Active inspection working state
  const currentChecklist: QualityChecklistItem[] = useMemo(() => {
    if (!activeInspection) return [];
    return (
      checklistByInspection[activeInspection.inspectionCode] ??
      activeInspection.checklist
    );
  }, [activeInspection, checklistByInspection]);

  const currentDefects: LocalDefectDraft[] = useMemo(() => {
    if (!activeInspection) return [];
    return defectsByInspection[activeInspection.inspectionCode] ?? [];
  }, [activeInspection, defectsByInspection]);

  const evaluatedCount = currentChecklist.filter(
    (c) => c.status !== "UNCHECKED"
  ).length;
  const passCount = currentChecklist.filter((c) => c.status === "PASS").length;
  const failCount = currentChecklist.filter((c) => c.status === "FAIL").length;
  const uncheckedItems = currentChecklist.filter(
    (c) => c.status === "UNCHECKED"
  );

  const recommendedPlan = useMemo(
    () => computeRecommendedReworkPlan(currentDefects),
    [currentDefects]
  );

  const chosenTargetStation: ProductionStationCode = useMemo(() => {
    if (!activeInspection) return "PACKAGING";
    return (
      reworkTargetByInspection[activeInspection.inspectionCode] ??
      recommendedPlan.suggestedTargetStation
    );
  }, [activeInspection, reworkTargetByInspection, recommendedPlan]);

  const targetValidation = useMemo(
    () => validateReworkTargetAgainstDefects(chosenTargetStation, currentDefects),
    [chosenTargetStation, currentDefects]
  );

  const plannedRouteSteps = useMemo(
    () => buildReworkRouteSteps(chosenTargetStation),
    [chosenTargetStation]
  );

  // API helpers
  const reloadRoleWorkspace = async (nextRole: QualityRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/quality?role=${nextRole}`);
      const data = (await res.json()) as QualityWorkspaceResponse;
      setRole(nextRole);
      setWorkspace(data);
      notify("success", `تم التبديل إلى دور «${QUALITY_ROLES[nextRole].titleAr}».`);
    } catch {
      notify("error", "تعذر تحديث بيانات الجودة للدور المختار.");
    } finally {
      setBusy(false);
    }
  };

  const postQualityAction = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const res = await fetch("/api/quality/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, ...body }),
      });
      const json = (await res.json()) as {
        workspace?: QualityWorkspaceResponse;
        messageAr?: string;
        error?: string;
        code?: string;
        inspection?: QualityInspectionDto;
        passSummary?: {
          doorCode: string;
          orderCode: string;
          inspectionCode: string;
          inspectorName: string;
          completedAt: string;
          attemptNumber: number;
        };
      };
      if (!res.ok) {
        notify("error", json.error || "تعذر تنفيذ الإجراء.");
        return { ok: false as const, error: json.error, code: json.code };
      }
      if (json.workspace) {
        setWorkspace(json.workspace);
      }
      return { ok: true as const, data: json };
    } catch {
      notify("error", "تعذر الاتصال بخدمة فحص الجودة.");
      return { ok: false as const, error: "NETWORK_ERROR" };
    } finally {
      setBusy(false);
    }
  };

  // Start / Resume Inspection
  const handleStartInspection = async () => {
    if (!selectedDoor) return;
    const res = await postQualityAction({
      action: "START_INSPECTION",
      doorCode: selectedDoor.doorCode,
    });
    if (res.ok) {
      notify("success", res.data.messageAr || "تم بدء الفحص بنجاح.");
    }
  };

  // Rate checklist item (with automatic defect slot creation on FAIL and clean removal on PASS)
  const handleRateItem = async (
    checkType: QualityChecklistType,
    nextStatus: "PASS" | "FAIL"
  ) => {
    if (!activeInspection) return;
    const inspCode = activeInspection.inspectionCode;
    const nextChecklist: QualityChecklistItem[] = currentChecklist.map((c) =>
      c.checkType === checkType
        ? { ...c, status: nextStatus, updatedAt: new Date().toISOString() }
        : c
    );

    setChecklistByInspection((prev) => ({ ...prev, [inspCode]: nextChecklist }));

    // Manage defect draft cards automatically
    setDefectsByInspection((prev) => {
      const cur = prev[inspCode] ?? [];
      let nextList: LocalDefectDraft[];
      if (nextStatus === "PASS") {
        nextList = cur.filter((d) => d.checkType !== checkType);
      } else {
        const hasForType = cur.some((d) => d.checkType === checkType);
        if (hasForType) {
          nextList = cur;
        } else {
          const defaultReason = getLiveReasonsForCheckType(checkType)[0];
          const newDefect: LocalDefectDraft = {
            localId: `loc-${checkType}-${Date.now()}`,
            checkType,
            reasonCode: defaultReason?.reasonCode ?? "DIM_OTHER",
            responsibleStation:
              defaultReason?.suggestedResponsibleStation ?? "CUTTING",
            returnStation:
              defaultReason?.suggestedReturnStation ?? "CUTTING",
            attributionOverrideReason: null,
            requiresEngineeringRevision: Boolean(
              defaultReason?.mayIndicateSpecIssue
            ),
            photoMetadata: null,
            previewDataUrl: null,
            notesAr: "",
          };
          nextList = [...cur, newDefect];
        }
      }
      const nextMap = { ...prev, [inspCode]: nextList };
      persistDefectDraftsSafe(nextMap);

      // Keep suggested target station synced to earliest required station unless user explicitly overrode
      if (nextList.length > 0) {
        const rec = computeRecommendedReworkPlan(nextList);
        setReworkTargetByInspection((tPrev) => ({
          ...tPrev,
          [inspCode]: rec.suggestedTargetStation,
        }));
      }
      return nextMap;
    });

    // Persist partial checklist progress cleanly to PostgreSQL!
    await postQualityAction({
      action: "SAVE_CHECKLIST_PROGRESS",
      inspectionCode: inspCode,
      checklist: nextChecklist,
      changedItemType: checkType,
    });
  };

  const handleUpdateDimensions = (
    measuredWidthMm: number | null,
    measuredHeightMm: number | null
  ) => {
    if (!activeInspection || !selectedDoor) return;
    const inspCode = activeInspection.inspectionCode;
    const nextChecklist = currentChecklist.map((c) => {
      if (c.checkType !== "dimensions") return c;
      const summary =
        measuredWidthMm !== null || measuredHeightMm !== null
          ? `${measuredWidthMm ?? selectedDoor.widthMm} × ${measuredHeightMm ?? selectedDoor.heightMm} مم`
          : null;
      return {
        ...c,
        measuredWidthMm,
        measuredHeightMm,
        measuredSummaryAr: summary,
      };
    });
    setChecklistByInspection((prev) => ({ ...prev, [inspCode]: nextChecklist }));
  };

  const handleAddDefectForCheck = (checkType: QualityChecklistType) => {
    if (!activeInspection) return;
    const inspCode = activeInspection.inspectionCode;
    const defaultReason = getLiveReasonsForCheckType(checkType)[0];
    setDefectsByInspection((prev) => {
      const cur = prev[inspCode] ?? [];
      const nextList: LocalDefectDraft[] = [
        ...cur,
        {
          localId: `loc-${checkType}-${Date.now()}-${Math.floor(Math.random() * 99)}`,
          checkType,
          reasonCode: defaultReason?.reasonCode ?? "DIM_OTHER",
          responsibleStation:
            defaultReason?.suggestedResponsibleStation ?? "CUTTING",
          returnStation: defaultReason?.suggestedReturnStation ?? "CUTTING",
          attributionOverrideReason: null,
          requiresEngineeringRevision: false,
          photoMetadata: null,
          previewDataUrl: null,
          notesAr: "",
        },
      ];
      const nextMap = { ...prev, [inspCode]: nextList };
      persistDefectDraftsSafe(nextMap);
      return nextMap;
    });
  };

  const handleUpdateDefect = (
    localId: string,
    patch: Partial<LocalDefectDraft>
  ) => {
    if (!activeInspection) return;
    const inspCode = activeInspection.inspectionCode;
    setDefectsByInspection((prev) => {
      const cur = prev[inspCode] ?? [];
      const nextList = cur.map((d) =>
        d.localId === localId ? { ...d, ...patch } : d
      );
      const nextMap = { ...prev, [inspCode]: nextList };
      persistDefectDraftsSafe(nextMap);

      if (patch.returnStation || patch.reasonCode) {
        const rec = computeRecommendedReworkPlan(nextList);
        setReworkTargetByInspection((tPrev) => ({
          ...tPrev,
          [inspCode]: rec.suggestedTargetStation,
        }));
      }
      return nextMap;
    });
  };

  const handleRemoveDefect = (localId: string) => {
    if (!activeInspection) return;
    const inspCode = activeInspection.inspectionCode;
    setDefectsByInspection((prev) => {
      const nextList = (prev[inspCode] ?? []).filter(
        (d) => d.localId !== localId
      );
      const nextMap = { ...prev, [inspCode]: nextList };
      persistDefectDraftsSafe(nextMap);
      if (nextList.length > 0) {
        const rec = computeRecommendedReworkPlan(nextList);
        setReworkTargetByInspection((tPrev) => ({
          ...tPrev,
          [inspCode]: rec.suggestedTargetStation,
        }));
      }
      return nextMap;
    });
  };

  // PASS decision (Scenarios 1, 2, 9, 15)
  const handlePassInspection = async () => {
    if (!activeInspection) return;
    if (uncheckedItems.length > 0) {
      notify(
        "warn",
        `لا يمكن قبول فحص ناقص — استكمل تقييم: ${uncheckedItems
          .map((u) => u.labelAr)
          .join("، ")}.`
      );
      return;
    }
    if (failCount > 0) {
      notify(
        "error",
        "لا يمكن اعتماد «مطابق» لوجود بنود غير مطابقة — استخدم إجراء تسجيل عدم المطابقة."
      );
      return;
    }

    const res = await postQualityAction({
      action: "PASS_INSPECTION",
      inspectionCode: activeInspection.inspectionCode,
      checklist: currentChecklist,
      summaryNoteAr: summaryNoteByInspection[activeInspection.inspectionCode] ?? null,
    });

    if (res.ok && res.data.passSummary) {
      setPassSuccessSummary(res.data.passSummary);
      notify("success", res.data.messageAr || "اجتاز الباب فحص الجودة.");
    }
  };

  // FAIL decision (Scenarios 3, 4, 5, 6, 7, 8, 10)
  const handleFailInspection = async (
    resolutionMode: "APPROVE_AND_ROUTE_REWORK" | "HOLD_PENDING_DECISION"
  ) => {
    if (!activeInspection) return;
    const inspCode = activeInspection.inspectionCode;

    if (uncheckedItems.length > 0) {
      notify(
        "warn",
        `يرجى استكمال تقييم جميع البنود الستة قبل إغلاق الفحص بالرفض (${uncheckedItems
          .map((u) => u.labelAr)
          .join("، ")}).`
      );
      return;
    }

    // Validate required notes & station override justifications client-side for immediate feedback
    for (const d of currentDefects) {
      const defMeta = liveDefectReasonMap[d.reasonCode];
      if (defMeta?.requiresNote && !d.notesAr?.trim()) {
        notify("error", `الملاحظة إلزامية عند اختيار «${defMeta.labelAr}».`);
        return;
      }
      if (
        defMeta &&
        d.responsibleStation !== defMeta.suggestedResponsibleStation &&
        !d.attributionOverrideReason?.trim()
      ) {
        notify(
          "error",
          `أدخل سبب تعديل المحطة المسؤولة من «${STATION_NAME_AR[defMeta.suggestedResponsibleStation]}» إلى «${STATION_NAME_AR[d.responsibleStation]}».`
        );
        return;
      }
    }

    const overrideAccepted = Boolean(overrideAcceptedByInspection[inspCode]);
    if (targetValidation.hasSkippedEarlierDefects && !overrideAccepted) {
      notify(
        "warn",
        targetValidation.warningMessageAr ??
          "محطة العودة المختارة تتجاوز عيباً أقدم — اختر المحطة الأقدم أو أكّد الاستثناء."
      );
      return;
    }

    const res = await postQualityAction({
      action: "FAIL_INSPECTION",
      inspectionCode: inspCode,
      checklist: currentChecklist,
      defects: currentDefects.map((d) => ({
        checkType: d.checkType,
        reasonCode: d.reasonCode,
        responsibleStation: d.responsibleStation,
        attributionOverrideReason: d.attributionOverrideReason,
        returnStation: d.returnStation,
        requiresEngineeringRevision: d.requiresEngineeringRevision,
        photoMetadata: d.photoMetadata,
        notesAr: d.notesAr,
      })),
      resolutionMode,
      targetStation: chosenTargetStation,
      reworkReasonAr:
        reworkReasonByInspection[inspCode]?.trim() ||
        `معالجة ${currentDefects.length} عيب مسجل بدءاً من محطة ${STATION_NAME_AR[chosenTargetStation]}.`,
      overrideWarningAccepted: overrideAccepted,
      summaryNoteAr: summaryNoteByInspection[inspCode] ?? null,
    });

    if (res.ok) {
      notify("success", res.data.messageAr || "تم تسجيل عدم المطابقة وخطة المعالجة.");
      // Clear local draft for closed inspection
      setDefectsByInspection((prev) => {
        const next = { ...prev };
        delete next[inspCode];
        persistDefectDraftsSafe(next);
        return next;
      });
      // Select next door in queue if available
      const nextQueue = res.data.workspace
        ? computeQualityQueue(
            res.data.workspace.doors,
            res.data.workspace.inspections,
            Date.now()
          )
        : [];
      if (resolutionMode === "APPROVE_AND_ROUTE_REWORK" && nextQueue[0]) {
        setSelectedDoorCode(nextQueue[0].door.doorCode);
      }
    }
  };

  // Approve PROPOSED rework plan on a Quality Hold door (DR-000565!)
  const handleApproveHoldPlan = async () => {
    if (!holdProposedPlan) return;
    const chosen =
      holdTargetOverride[holdProposedPlan.reworkPlanCode] ??
      holdProposedPlan.targetStation;
    const res = await postQualityAction({
      action: "APPROVE_HOLD_REWORK_PLAN",
      reworkPlanCode: holdProposedPlan.reworkPlanCode,
      targetStation: chosen,
      overrideWarningAccepted: true,
    });
    if (res.ok) {
      notify("success", res.data.messageAr || "تم اعتماد خطة إعادة العمل.");
    }
  };

  const handleExportJson = () => {
    const payload = buildQualityExportPayload({
      exportedAt: new Date(nowMs).toISOString(),
      doors: workspace.doors,
      inspections: workspace.inspections,
      defects: workspace.defects,
      reworkPlans: workspace.reworkPlans,
      events: workspace.events,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-quality-records-${new Date(nowMs).toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "تم تصدير سجلات الجودة وإعادة العمل بصيغة JSON.");
  };

  const handleImportJson = async (rawJson: string) => {
    const res = await postQualityAction({ action: "IMPORT_JSON", rawJson });
    if (res.ok) {
      notify("success", res.data.messageAr || "تم الاستيراد بنجاح.");
      setDemoToolsOpen(false);
    }
  };

  const handleResetDemo = async () => {
    const res = await postQualityAction({ action: "RESET_DEMO_DATA" });
    if (res.ok) {
      setChecklistByInspection({});
      setDefectsByInspection({});
      setReworkTargetByInspection({});
      setReworkReasonByInspection({});
      setOverrideAcceptedByInspection({});
      try {
        window.localStorage.removeItem(LOCAL_DRAFT_STORAGE_KEY);
      } catch {
        // Ignore
      }
      setSelectedDoorCode("DR-000531");
      setDemoToolsOpen(false);
      notify("success", res.data.messageAr || "تمت استعادة بيانات العرض.");
    }
  };

  const handleSimulateCompleteRework = async (doorCode: string) => {
    const res = await postQualityAction({
      action: "SIM_COMPLETE_REWORK_TO_REINSPECTION",
      doorCode,
    });
    if (res.ok) {
      setSelectedDoorCode(doorCode);
      setQueueSegment("waiting");
      setDemoToolsOpen(false);
      notify("success", res.data.messageAr || "عاد الباب لطابور إعادة الفحص.");
    }
  };

  // Notifications list derived from real queue/hold/repeat-rework data
  const notifications = useMemo(() => {
    const items: Array<{ id: string; titleAr: string; doorCode: string; tone: string }> =
      [];
    for (const h of holdDoors) {
      items.push({
        id: `n-hold-${h.doorCode}`,
        titleAr: `باب في حجز الجودة بانتظار اعتماد خطة المعالجة: ${h.doorCode}`,
        doorCode: h.doorCode,
        tone: "rose",
      });
    }
    for (const q of qualityQueue.filter(
      (e) => e.inspectionType === "REINSPECTION"
    )) {
      items.push({
        id: `n-reinsp-${q.door.doorCode}`,
        titleAr: `إعادة فحص جاهزة (المحاولة #${q.attemptNumber}): ${q.door.doorCode}`,
        doorCode: q.door.doorCode,
        tone: "amber",
      });
    }
    if (qualityQueue[0]) {
      items.push({
        id: `n-fifo-${qualityQueue[0].door.doorCode}`,
        titleAr: `الأقدم في طابور الجودة: ${qualityQueue[0].door.doorCode} (${qualityQueue[0].waitLabelAr})`,
        doorCode: qualityQueue[0].door.doorCode,
        tone: "emerald",
      });
    }
    return items.slice(0, 6);
  }, [holdDoors, qualityQueue]);

  // Surface styles
  const pageBg = darkMode
    ? "bg-[#12100E] text-stone-100"
    : "bg-[#FAF8F5] text-[#171412]";
  const surfaceCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const subtleCls = darkMode
    ? "border-stone-800 bg-stone-900/75"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  // Queue Panel Render Helper (shared between Desktop Right Column & Tablet Collapsible Drawer)
  const renderQueuePanelContent = () => (
    <div className="flex h-full flex-col gap-3">
      {/* Segment Switcher */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {[
          {
            key: "waiting" as const,
            label: `بانتظار الفحص (${qualityQueue.length})`,
          },
          {
            key: "hold" as const,
            label: `حجز جودة (${holdDoors.length})`,
          },
          {
            key: "rework" as const,
            label: `إعادة عمل (${reworkDoors.length})`,
          },
          {
            key: "ready" as const,
            label: `جاهز (${readyDoors.length})`,
          },
          {
            key: "all_doors" as const,
            label: `كل الأبواب (${workspace.doors.length})`,
          },
        ].map((seg) => (
          <button
            key={seg.key}
            type="button"
            data-testid={`queue-segment-${seg.key}`}
            onClick={() => setQueueSegment(seg.key)}
            className={`rounded-xl border px-2 py-1.5 text-[11px] font-extrabold transition ${
              queueSegment === seg.key
                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                : `${subtleCls} hover:border-[#B87A3D]`
            }`}
          >
            {seg.label}
          </button>
        ))}
      </div>

      {/* Search & Filters for Waiting Queue */}
      {queueSegment === "waiting" && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              data-testid="queue-search-input"
              placeholder="بحث برقم الباب أو الطلب..."
              className={`w-full rounded-xl border py-2 pl-3 pr-9 text-xs font-semibold ${
                darkMode
                  ? "border-stone-700 bg-stone-950 text-stone-100"
                  : "border-[#D8CBB8] bg-[#FAF8F5] text-[#171412]"
              }`}
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={modelFilter}
              onChange={(e) =>
                setModelFilter(e.target.value as DoorModelCode | "ALL")
              }
              aria-label="تصفية حسب الموديل"
              className={`rounded-xl border px-2 py-1.5 text-[11px] font-bold ${
                darkMode
                  ? "border-stone-700 bg-stone-950"
                  : "border-[#D8CBB8] bg-white"
              }`}
            >
              <option value="ALL">كل الموديلات</option>
              <option value="FLAT">FLAT</option>
              <option value="LINE-H">LINE-H</option>
              <option value="GLASS-S">GLASS-S</option>
            </select>

            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(
                  e.target.value as QualityInspectionType | "ALL"
                )
              }
              aria-label="تصفية حسب نوع الفحص"
              className={`rounded-xl border px-2 py-1.5 text-[11px] font-bold ${
                darkMode
                  ? "border-stone-700 bg-stone-950"
                  : "border-[#D8CBB8] bg-white"
              }`}
            >
              <option value="ALL">أولي + إعادة فحص</option>
              <option value="INITIAL">فحص أولي</option>
              <option value="REINSPECTION">إعادة فحص</option>
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
              <input
                type="checkbox"
                checked={priorityOnly}
                onChange={(e) => setPriorityOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#B87A3D]"
              />
              <span>الأولوية المرتفعة فقط</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setModelFilter("ALL");
                setTypeFilter("ALL");
                setPriorityOnly(false);
              }}
              className="font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
            >
              الأقدم أولاً (FIFO)
            </button>
          </div>
        </div>
      )}

      {/* Queue List */}
      <div
        data-testid="quality-queue-list"
        className="flex-1 space-y-2 overflow-y-auto pl-0.5"
      >
        {queueSegment === "waiting" ? (
          filteredQueue.length === 0 ? (
            <div className={`rounded-2xl border p-5 text-center text-xs ${subtleCls}`}>
              لا توجد أبواب مطابقة للفلاتر الحالية في طابور انتظار الجودة.
            </div>
          ) : (
            filteredQueue.map((entry, idx) => {
              const isSelected = selectedDoorCode === entry.door.doorCode;
              const swatch =
                COLOR_SWATCH_META[entry.door.colorCode] ??
                COLOR_SWATCH_META.light_oak;

              return (
                <button
                  key={entry.door.doorCode}
                  type="button"
                  data-testid={`queue-item-${entry.door.doorCode}`}
                  onClick={() => {
                    setSelectedDoorCode(entry.door.doorCode);
                    setTabletQueueDrawerOpen(false);
                  }}
                  className={`block w-full rounded-2xl border p-3 text-right transition ${
                    isSelected
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/10 ring-2 ring-[#0E6B4E]/30"
                      : `${subtleCls} hover:border-[#B87A3D]`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-md bg-stone-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-stone-700">
                        #{idx + 1}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono text-sm font-black tracking-tight"
                      >
                        {entry.door.doorCode}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      {entry.priority !== "normal" && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            entry.priority === "urgent"
                              ? "bg-rose-100 text-rose-800"
                              : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {entry.priority === "urgent" ? "عاجل" : "أولوية"}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          entry.inspectionType === "REINSPECTION"
                            ? "bg-purple-100 text-purple-900 dark:bg-purple-950/60 dark:text-purple-200"
                            : "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                        }`}
                      >
                        {entry.inspectionType === "REINSPECTION"
                          ? `إعادة فحص #${entry.attemptNumber}`
                          : "فحص أولي"}
                      </span>
                    </div>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-stone-600 dark:text-stone-300">
                    <span dir="ltr" className="font-mono font-bold">
                      {entry.door.orderCode}
                    </span>
                    <span>{entry.door.modelCode}</span>
                    <span dir="ltr" className="font-mono">
                      {entry.door.widthMm}×{entry.door.heightMm}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-xs border"
                        style={{
                          backgroundColor: swatch.baseHex,
                          borderColor: swatch.borderHex,
                        }}
                      />
                      <span>{entry.door.colorNameAr}</span>
                    </span>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-stone-200/70 pt-1.5 text-[10.5px] dark:border-stone-800">
                    <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      <span>ينتظر منذ {entry.waitLabelAr}</span>
                    </span>
                    {entry.activeInspectionCode && (
                      <span className="rounded-md bg-amber-200/80 px-1.5 py-0.5 font-extrabold text-amber-950">
                        جارٍ الفحص
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )
        ) : (
          (queueSegment === "hold"
            ? holdDoors
            : queueSegment === "rework"
              ? reworkDoors
              : queueSegment === "ready"
                ? readyDoors
                : workspace.doors
          ).map((door) => {
            const isSelected = selectedDoorCode === door.doorCode;
            return (
              <button
                key={door.doorCode}
                type="button"
                data-testid={`door-list-item-${door.doorCode}`}
                onClick={() => {
                  setSelectedDoorCode(door.doorCode);
                  setTabletQueueDrawerOpen(false);
                }}
                className={`block w-full rounded-2xl border p-3 text-right transition ${
                  isSelected
                    ? "border-[#0E6B4E] bg-[#0E6B4E]/10 ring-2 ring-[#0E6B4E]/30"
                    : `${subtleCls} hover:border-[#B87A3D]`
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-mono text-sm font-black">
                    {door.doorCode}
                  </span>
                  <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-extrabold text-stone-800 dark:bg-stone-800 dark:text-stone-200">
                    {door.locationKind === "quality_hold"
                      ? "حجز جودة"
                      : door.locationKind === "quality_queue"
                        ? "بانتظار الجودة"
                        : door.locationKind === "ready"
                          ? "جاهز"
                          : door.isRework
                            ? `إعادة عمل (${door.locationStation ? STATION_NAME_AR[door.locationStation] : ""})`
                            : door.locationStation
                              ? STATION_NAME_AR[door.locationStation]
                              : "تصنيع"}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-stone-500">
                  <span dir="ltr" className="font-mono">
                    {door.orderCode}
                  </span>
                  <span>
                    {door.modelCode} · {door.colorNameAr}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  // Restricted External Role Guard (Server-Side Enforced!)
  if (workspace.restrictedExternalRole) {
    return (
      <div
        dir="rtl"
        data-testid="quality-restricted-view"
        className={`flex min-h-screen flex-col items-center justify-center p-6 ${pageBg}`}
      >
        <div
          className={`w-full max-w-lg rounded-3xl border p-8 text-center shadow-lg ${surfaceCls}`}
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <Lock className="h-8 w-8" />
          </div>
          <h1 className="mt-4 text-xl font-black">
            وصول مقيّد — شاشة فحص الجودة داخلية للمصنع
          </h1>
          <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
            {roleMeta.scopeNoteAr}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/track"
              className="rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-sm font-extrabold text-white"
            >
              الانتقال لبوابة التتبع العامة
            </Link>
            <button
              type="button"
              onClick={() => void reloadRoleWorkspace("production_manager")}
              className="rounded-xl border border-stone-300 px-5 py-2.5 text-sm font-bold dark:border-stone-700"
            >
              العودة بدور مدير الإنتاج
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SindeanAppShell
      activeNavId="quality"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      sidebarCollapseTestId="toggle-sidebar-btn"
      breadcrumbs={[
        { label: "الإنتاج", href: "/production-board" },
        { label: "فحص الجودة وإعادة العمل" },
      ]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {riyadhClock.timeAr}
          </span>
        </>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "quality-role-selector",
        ariaLabel: "تبديل الدور التشغيلي",
        onChange: (next) => void reloadRoleWorkspace(next as QualityRoleKey),
        options: [
          { value: "production_manager", labelAr: "مدير الإنتاج (م. راشد)", shortLabelAr: "مدير الإنتاج", actorName: "م. راشد" },
          { value: "quality_inspector", labelAr: "مسؤول الجودة (م. ناصر)", shortLabelAr: "مسؤول الجودة", actorName: "م. ناصر" },
          { value: "factory_manager", labelAr: "مدير المصنع (م. عبدالكريم)", shortLabelAr: "مدير المصنع", actorName: "م. عبدالكريم" },
          { value: "station_worker", labelAr: "عامل محطة (عرض فقط)", shortLabelAr: "عامل محطة", actorName: "عرض فقط" },
          { value: "distributor", labelAr: "موزع معتمد (مقيّد)", shortLabelAr: "موزع معتمد", actorName: "وصول مقيّد" },
          { value: "customer", labelAr: "عميل (مقيّد)", shortLabelAr: "عميل", actorName: "وصول مقيّد" },
        ],
      }}
      notifications={{
        localTitleAr: "تنبيهات الجودة",
        scopeRole: role,
        localBadgeCount: notifications.length,
        localAlerts: notifications.map((n) => ({
          id: n.id,
          titleAr: n.titleAr,
          severity: "warning" as const,
          badgeAr: n.doorCode,
          onClick: () => {
            setActiveTab("inspect");
            setSelectedDoorCode(n.doorCode);
          },
        })),
      }}
    >
      {/* Tablet Collapsible Queue Drawer (for 768px–1279px!) */}
      {tabletQueueDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-start bg-black/55 xl:hidden"
          onClick={() => setTabletQueueDrawerOpen(false)}
        >
          <div
            className={`flex h-full w-[340px] max-w-[92vw] flex-col border-l p-4 shadow-2xl ${surfaceCls}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-black">بانتظار فحص الجودة (FIFO)</h2>
              <button
                type="button"
                onClick={() => setTabletQueueDrawerOpen(false)}
                aria-label="إغلاق قائمة الانتظار"
                className="rounded-xl p-1.5"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              {renderQueuePanelContent()}
            </div>
          </div>
        </div>
      )}

      {/* Page Content */}
      <main className="mx-auto w-full max-w-[1640px] flex-1 space-y-4 p-4 sm:p-6">
          {/* Unified Executive Page Header */}
          <SindeanPageHeader
            title="فحص الجودة وإعادة العمل"
            badges={
              <>
                <SindeanStatusBadge tone="emerald">
                  {roleMeta.titleAr}
                </SindeanStatusBadge>
                {workspace.publishedRulesVersion && (
                  <Link
                    href="/rules?tab=stations"
                    data-testid="quality-rules-version-badge"
                    title="كتالوج أسباب الرفض ومسارات إعادة العمل المنشور من محرر القواعد والمحطات"
                  >
                    <SindeanStatusBadge tone="bronze" mono>
                      سياسات الجودة: {workspace.publishedRulesVersion}
                    </SindeanStatusBadge>
                  </Link>
                )}
              </>
            }
            description="بوابة التحقق المستقلة بعد محطة التغليف — فحص البنود الستة، توثيق عدم المطابقة، وتوجيه مسارات إعادة العمل دون مسح السجل التاريخي."
            actions={
              <button
                type="button"
                onClick={() => setDemoToolsOpen(true)}
                data-testid="open-demo-tools-btn"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#171412] px-3.5 text-xs font-extrabold text-[#FAF8F5] transition hover:bg-[#2a2521] dark:bg-[#B87A3D] dark:text-[#171412] cursor-pointer"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span>أدوات العرض وJSON</span>
              </button>
            }
          />

          {/* Operational Quality KPI Strip (Unified SindeanKpiCard) */}
          <section
            data-testid="quality-operational-summary"
            aria-label="مؤشرات فحص الجودة التشغيلية"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            <SindeanKpiCard
              compact
              label="بانتظار الفحص"
              tone="emerald"
              value={operationalSummary.waitingInspectionCount}
              valueTestId="kpi-waiting-count"
              sublabel="طابور FIFO حي"
              onClick={() => {
                setActiveTab("inspect");
                setQueueSegment("waiting");
              }}
            />

            <SindeanKpiCard
              compact
              label="فحوص جارية"
              tone="warning"
              value={operationalSummary.inProgressCount}
              sublabel="قيد التقييم الآن"
            />

            <SindeanKpiCard
              compact
              label="مقبولة اليوم"
              tone="emerald"
              value={operationalSummary.passedTodayCount}
              valueTestId="kpi-passed-today"
              sublabel={operationalSummary.periodLabelAr}
            />

            <SindeanKpiCard
              compact
              label="عدم مطابقة اليوم"
              tone="danger"
              value={operationalSummary.failedReportsTodayCount}
              valueTestId="kpi-failed-today"
              sublabel={`(${operationalSummary.defectsRecordedTodayCount} عيب مسجل)`}
            />

            <SindeanKpiCard
              compact
              label="في إعادة العمل / الحجز"
              tone="bronze"
              value={`${operationalSummary.activeReworkDoorsCount} / ${operationalSummary.qualityHoldDoorsCount}`}
              sublabel="إعادة عمل · حجز جودة"
              onClick={() => {
                setActiveTab("inspect");
                setQueueSegment("hold");
              }}
            />

            <SindeanKpiCard
              compact
              label="متوسط الانتظار"
              tone="neutral"
              value={
                operationalSummary.avgWaitMinutes !== null
                  ? `${operationalSummary.avgWaitMinutes} د`
                  : "—"
              }
              sublabel="قبل بدء فحص الجودة"
            />
          </section>

          {/* Unified Single-Row Workspace Tabs Bar */}
          <SindeanTabsBar
            ariaLabel="أقسام فحص الجودة"
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: "inspect",
                label: "فحص الأبواب",
                icon: <ClipboardCheck className="h-4 w-4" />,
                badge: operationalSummary.waitingInspectionCount,
                badgeTone: "emerald",
                testId: "tab-inspect-doors",
              },
              {
                key: "analytics",
                label: "تحليل إعادة العمل",
                icon: <BarChart3 className="h-4 w-4" />,
                testId: "tab-rework-analytics",
              },
            ]}
            endSlot={
              activeTab === "inspect" ? (
                <button
                  type="button"
                  onClick={() => setTabletQueueDrawerOpen(true)}
                  data-testid="open-tablet-queue-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-black text-[#0E6B4E] xl:hidden dark:text-emerald-300 cursor-pointer"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  <span>قائمة الانتظار ({qualityQueue.length})</span>
                </button>
              ) : undefined
            }
          />

          {/* Read-only notice for station_worker */}
          {!roleMeta.canInspectAndDecide && (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
              <Lock className="h-4 w-4 shrink-0" />
              <span>{roleMeta.scopeNoteAr}</span>
            </div>
          )}

          {/* TAB 1: DOOR INSPECTION WORKSPACE */}
          {activeTab === "inspect" ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[276px_minmax(0,1fr)_292px]">
              {/* RIGHT COLUMN (Desktop xl+): Quality Queue (FIFO) */}
              <aside
                aria-label="قائمة انتظار فحص الجودة"
                className={`hidden max-h-[calc(100vh-215px)] flex-col rounded-2xl border p-3.5 shadow-xs xl:sticky xl:top-[128px] xl:flex ${surfaceCls}`}
              >
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-sm font-black">بانتظار الفحص (FIFO)</h2>
                  <span className="rounded-full bg-[#0E6B4E]/12 px-2 py-0.5 font-mono text-xs font-black text-[#0E6B4E] dark:text-emerald-300">
                    {qualityQueue.length}
                  </span>
                </div>
                <div className="min-h-0 flex-1 overflow-hidden">
                  {renderQueuePanelContent()}
                </div>
              </aside>

              {/* CENTER COLUMN: Door Card + Eligibility/Reinspection + 6-Item Checklist */}
              <div className="min-w-0 space-y-4">
                {!selectedDoor ? (
                  <div
                    className={`rounded-2xl border p-10 text-center ${surfaceCls}`}
                  >
                    <ShieldCheck className="mx-auto h-12 w-12 text-[#0E6B4E]" />
                    <h2 className="mt-3 text-lg font-black">
                      اختر باباً من قائمة انتظار الفحص للبدء
                    </h2>
                    <p className="mt-1 text-xs text-stone-500">
                      تُرتب القائمة تلقائياً حسب الأقدم في دخول بوابة الجودة (FIFO).
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Reinspection Context Banner (Section 26 & Scenarios 9–10) */}
                    {previousFailedInspection &&
                      selectedDoor.locationKind === "quality_queue" && (
                        <div
                          data-testid="reinspection-context-banner"
                          className={`space-y-2.5 rounded-2xl border-2 border-purple-400 p-4 text-xs ${
                            darkMode
                              ? "bg-purple-950/30 text-purple-100"
                              : "bg-purple-50/90 text-purple-950"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-black">
                              <RotateCcw className="h-4 w-4 text-purple-600 dark:text-purple-300" />
                              <span>
                                إعادة فحص جودة — دورة فحص مستقلة جديدة (المحاولة #
                                {eligibility.eligible
                                  ? eligibility.attemptNumber
                                  : previousFailedInspection.attemptNumber + 1}
                                )
                              </span>
                            </div>
                            <span
                              dir="ltr"
                              className="rounded-lg bg-purple-200/80 px-2 py-0.5 font-mono text-[11px] font-black text-purple-950"
                            >
                              المرجع السابق: {previousFailedInspection.inspectionCode}
                            </span>
                          </div>

                          <p className="font-semibold">
                            <strong>أسباب الرفض السابقة المحفوظة:</strong>{" "}
                            {previousFailedInspection.defects.length > 0
                              ? previousFailedInspection.defects
                                  .map(
                                    (d) =>
                                      `${d.reasonDescriptionAr} (المسؤولة: ${STATION_NAME_AR[d.responsibleStation]})`
                                  )
                                  .join(" + ")
                              : previousFailedInspection.summaryNoteAr}
                          </p>

                          {previousCompletedReworkPlan && (
                            <ReworkRouteVisualizer
                              targetStation={
                                previousCompletedReworkPlan.targetStation
                              }
                              routeSteps={
                                previousCompletedReworkPlan.requiredOperations
                              }
                              completedOperations={
                                previousCompletedReworkPlan.completedOperations
                              }
                              isFuturePlan={false}
                              darkMode={darkMode}
                            />
                          )}

                          <p className="text-[11px] opacity-80">
                            قاعدة السجل: لا يتم تعديل نتيجة الفحص السابق المرفوض؛
                            سيتم إنشاء سجل فحص جديد مستقل مرتبط بدورة إعادة
                            العمل.
                          </p>
                        </div>
                      )}

                    {/* Ineligible Door Banner (Section 8 & Scenario 14) */}
                    {!eligibility.eligible &&
                      selectedDoor.locationKind !== "quality_hold" && (
                        <div
                          data-testid="ineligible-door-banner"
                          data-reason={eligibility.reasonCode}
                          className={`rounded-2xl border-2 border-rose-400 p-4 ${
                            darkMode
                              ? "bg-rose-950/35 text-rose-100"
                              : "bg-rose-50 text-rose-950"
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <AlertOctagon className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
                            <div className="space-y-1.5">
                              <h2 className="text-base font-black">
                                {eligibility.headlineAr}
                              </h2>
                              <p className="text-xs leading-relaxed">
                                {eligibility.detailAr}
                              </p>
                              <div className="flex flex-wrap gap-2 pt-1">
                                <Link
                                  href={`/production-board?doorId=${selectedDoor.doorCode}`}
                                  className="inline-flex items-center gap-1 rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-extrabold text-white"
                                >
                                  <span>متابعة الباب في لوحة الإنتاج (10)</span>
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </Link>
                                {selectedDoor.isRework &&
                                  selectedDoor.locationStation && (
                                    <Link
                                      href={`/station?station=${selectedDoor.locationStation.toLowerCase()}`}
                                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500 bg-white px-3 py-1.5 text-xs font-extrabold text-rose-900"
                                    >
                                      <span>فتح شاشة المحطة (11)</span>
                                      <ExternalLink className="h-3.5 w-3.5" />
                                    </Link>
                                  )}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Quality Hold Resolution Banner (DR-000565 or any held door!) */}
                    {selectedDoor.locationKind === "quality_hold" &&
                      holdProposedPlan && (
                        <div
                          data-testid="quality-hold-resolution-panel"
                          className={`space-y-3 rounded-2xl border-2 border-amber-500 p-4 ${
                            darkMode
                              ? "bg-amber-950/30 text-amber-100"
                              : "bg-amber-50 text-amber-950"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-base font-black">
                              <ShieldAlert className="h-5 w-5 text-amber-600" />
                              <span>
                                متوقف — حجز جودة بانتظار اعتماد خطة المعالجة (
                                {holdProposedPlan.reworkPlanCode})
                              </span>
                            </div>
                            <span className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-black text-amber-950">
                              خطة مقترحة
                            </span>
                          </div>
                          <p className="text-xs font-semibold">
                            {holdProposedPlan.reasonAr}
                          </p>
                          <ReworkRouteVisualizer
                            targetStation={
                              holdTargetOverride[
                                holdProposedPlan.reworkPlanCode
                              ] ?? holdProposedPlan.targetStation
                            }
                            routeSteps={buildReworkRouteSteps(
                              holdTargetOverride[
                                holdProposedPlan.reworkPlanCode
                              ] ?? holdProposedPlan.targetStation
                            )}
                            isFuturePlan={true}
                            darkMode={darkMode}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <label className="flex items-center gap-2 text-xs font-bold">
                              <span>محطة بدء إعادة العمل:</span>
                              <select
                                value={
                                  holdTargetOverride[
                                    holdProposedPlan.reworkPlanCode
                                  ] ?? holdProposedPlan.targetStation
                                }
                                onChange={(e) =>
                                  setHoldTargetOverride((prev) => ({
                                    ...prev,
                                    [holdProposedPlan.reworkPlanCode]: e.target
                                      .value as ProductionStationCode,
                                  }))
                                }
                                className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 text-xs font-bold text-[#171412]"
                              >
                                {PRODUCTION_STATIONS_ORDER.map((st) => (
                                  <option key={st} value={st}>
                                    {STATION_NAME_AR[st]}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <button
                              type="button"
                              disabled={busy || !roleMeta.canApproveReworkPlan}
                              data-testid="approve-hold-plan-btn"
                              onClick={() => void handleApproveHoldPlan()}
                              className="inline-flex items-center gap-2 rounded-2xl bg-[#0E6B4E] px-5 py-3 text-xs font-black text-white shadow-sm hover:bg-[#0b5840] disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>
                                اعتماد خطة إعادة العمل وإحالة الباب للإنتاج
                              </span>
                            </button>
                          </div>
                        </div>
                      )}

                    {/* Approved Door Specification Card + Dynamic SVG */}
                    <QualityDoorSpecCard
                      door={selectedDoor}
                      darkMode={darkMode}
                      inspectionCount={selectedDoorInspections.length}
                      reworkCount={selectedDoorReworkPlans.length}
                      onOpenHistory={() => setHistoryDrawerOpen(true)}
                    />

                    {/* Start Inspection CTA OR Active 6-Item Quality Checklist */}
                    {eligibility.eligible && !activeInspection && (
                      <div
                        data-testid="start-inspection-card"
                        className={`flex flex-col items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-[#0E6B4E]/50 p-6 text-center sm:flex-row sm:text-right ${surfaceCls}`}
                      >
                        <div className="space-y-1">
                          <h2 className="text-lg font-black text-[#0E6B4E] dark:text-emerald-400">
                            {eligibility.headlineAr}
                          </h2>
                          <p className="text-xs text-stone-600 dark:text-stone-300">
                            {eligibility.detailAr}
                          </p>
                          <p className="text-[11px] text-stone-500">
                            الفاحص المسجل: <strong>{roleMeta.actorName}</strong>{" "}
                            · نسخة المواصفات:{" "}
                            <span dir="ltr" className="font-mono font-bold">
                              {selectedDoor.specVersion}
                            </span>
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={busy || !roleMeta.canInspectAndDecide}
                          data-testid="btn-start-inspection"
                          onClick={() => void handleStartInspection()}
                          className="flex min-h-[60px] shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-[#0E6B4E] px-8 text-base font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-[#0a553e] disabled:opacity-50"
                        >
                          <Play className="h-5 w-5 fill-current" />
                          <span>
                            {eligibility.mode === "REINSPECTION"
                              ? "بدء إعادة الفحص"
                              : "بدء الفحص"}
                          </span>
                        </button>
                      </div>
                    )}

                    {activeInspection && (
                      <QualityChecklistPanel
                        door={selectedDoor}
                        checklist={currentChecklist}
                        defectDrafts={currentDefects}
                        defectReasonCatalog={liveDefectCatalog}
                        readOnly={!roleMeta.canInspectAndDecide || busy}
                        darkMode={darkMode}
                        onRateItem={(checkType, status) =>
                          void handleRateItem(checkType, status)
                        }
                        onUpdateDimensions={handleUpdateDimensions}
                        onAddDefectForCheck={handleAddDefectForCheck}
                        onUpdateDefect={handleUpdateDefect}
                        onRemoveDefect={handleRemoveDefect}
                      />
                    )}
                  </>
                )}
              </div>

              {/* LEFT COLUMN: Decision Summary & Unified Rework Plan Builder */}
              <aside
                aria-label="ملخص قرار الجودة وخطة إعادة العمل"
                data-testid="quality-decision-panel"
                className={`space-y-4 rounded-2xl border p-4 shadow-xs xl:sticky xl:top-[128px] xl:self-start ${surfaceCls}`}
              >
                <div className="border-b border-stone-200/80 pb-3 dark:border-stone-800">
                  <h2 className="text-base font-black">ملخص القرار النهائي</h2>
                  {activeInspection ? (
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-stone-500">
                      <span dir="ltr" className="font-mono font-bold">
                        {activeInspection.inspectionCode}
                      </span>
                      <span>
                        المحاولة #{activeInspection.attemptNumber} ·{" "}
                        {activeInspection.inspectorName}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-stone-500">
                      ابدأ الفحص لتفعيل مؤشر التقدم وخيارات القرار.
                    </p>
                  )}
                </div>

                {/* Progress Indicator (Section 13) */}
                {activeInspection && (
                  <>
                    <div className={`space-y-2 rounded-2xl border p-3.5 ${subtleCls}`}>
                      <div className="flex items-center justify-between text-xs font-black">
                        <span data-testid="checklist-progress-label">
                          {evaluatedCount} من 6 بنود تم فحصها
                        </span>
                        <span dir="ltr" className="font-mono text-xs">
                          {Math.round((evaluatedCount / 6) * 100)}%
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            failCount > 0
                              ? "bg-rose-600"
                              : evaluatedCount === 6
                                ? "bg-[#0E6B4E]"
                                : "bg-[#B87A3D]"
                          }`}
                          style={{ width: `${(evaluatedCount / 6) * 100}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1 text-center text-[11px] font-bold">
                        <div className="rounded-lg bg-emerald-100/80 py-1 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                          مطابق: {passCount}
                        </div>
                        <div className="rounded-lg bg-rose-100/80 py-1 text-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                          غير مطابق: {failCount}
                        </div>
                        <div className="rounded-lg bg-stone-200/80 py-1 text-stone-700 dark:bg-stone-800 dark:text-stone-300">
                          متبقٍ: {uncheckedItems.length}
                        </div>
                      </div>
                    </div>

                    {/* Optional Inspector Summary Note */}
                    <div>
                      <label className="mb-1 block text-xs font-bold">
                        ملاحظة ختامية على تقرير الفحص (اختياري):
                      </label>
                      <textarea
                        rows={2}
                        value={
                          summaryNoteByInspection[
                            activeInspection.inspectionCode
                          ] ?? ""
                        }
                        onChange={(e) =>
                          setSummaryNoteByInspection((prev) => ({
                            ...prev,
                            [activeInspection.inspectionCode]: e.target.value,
                          }))
                        }
                        placeholder="أي ملاحظة مختصرة لتقرير الفحص..."
                        className={`w-full rounded-xl border px-3 py-2 text-xs ${
                          darkMode
                            ? "border-stone-700 bg-stone-950"
                            : "border-[#D8CBB8] bg-[#FAF8F5]"
                        }`}
                      />
                    </div>

                    {/* CASE A: ZERO FAILED ITEMS -> PASS DECISION (Sections 13 & 14) */}
                    {failCount === 0 ? (
                      <div className="space-y-2.5">
                        {uncheckedItems.length > 0 && (
                          <div
                            data-testid="incomplete-checklist-warning"
                            className="rounded-xl border border-amber-400/70 bg-amber-50 p-3 text-xs font-bold text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
                          >
                            لا يمكن قبول الفحص قبل استكمال البنود المتبقية:{" "}
                            {uncheckedItems.map((u) => u.labelAr).join("، ")}.
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={
                            busy ||
                            !roleMeta.canInspectAndDecide ||
                            evaluatedCount < 6
                          }
                          data-testid="btn-pass-inspection"
                          onClick={() => void handlePassInspection()}
                          className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-4 text-sm font-black text-white shadow-md shadow-emerald-900/20 transition hover:bg-[#0a553e] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <CheckCircle2 className="h-5 w-5" />
                          <span>قبول الفحص وتحويل الباب إلى جاهز</span>
                        </button>
                      </div>
                    ) : (
                      /* CASE B: >= 1 FAILED ITEM -> UNIFIED REWORK PLAN & REJECT DECISION (Sections 16, 19, 21–24) */
                      <div
                        data-testid="rework-plan-builder"
                        className="space-y-3"
                      >
                        <div className="rounded-xl border border-rose-300 bg-rose-50/80 p-3 text-xs font-bold text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                          <div className="flex items-center gap-1.5 font-black">
                            <XCircle className="h-4 w-4 text-rose-600" />
                            <span>
                              تم رصد {currentDefects.length} عيب ضمن{" "}
                              {failCount} بند غير مطابق — لا يمكن تحويل الباب
                              إلى جاهز.
                            </span>
                          </div>
                          <ul className="mt-2 list-inside list-disc space-y-1 text-[11px] font-semibold">
                            {currentDefects.map((d) => (
                              <li key={d.localId}>
                                {liveDefectReasonMap[d.reasonCode]?.labelAr ??
                                  d.reasonCode}{" "}
                                (المسؤولة: {STATION_NAME_AR[d.responsibleStation]}{" "}
                                · العودة: {STATION_NAME_AR[d.returnStation]})
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Unified Target Return Station Selector */}
                        <div className={`space-y-2 rounded-2xl border p-3.5 ${subtleCls}`}>
                          <label className="block text-xs font-black">
                            محطة بدء إعادة العمل الموحدة للباب:
                          </label>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400">
                            الاختيار المقترح (أقدم محطة مطلوبة لتغطية كل العيوب):{" "}
                            <strong>
                              {STATION_NAME_AR[recommendedPlan.suggestedTargetStation]}
                            </strong>
                          </p>
                          <select
                            value={chosenTargetStation}
                            data-testid="select-rework-target-station"
                            onChange={(e) => {
                              const nextSt = e.target
                                .value as ProductionStationCode;
                              setReworkTargetByInspection((prev) => ({
                                ...prev,
                                [activeInspection.inspectionCode]: nextSt,
                              }));
                              setOverrideAcceptedByInspection((prev) => ({
                                ...prev,
                                [activeInspection.inspectionCode]: false,
                              }));
                            }}
                            className={`w-full rounded-xl border px-3 py-2 text-xs font-black ${
                              darkMode
                                ? "border-stone-700 bg-stone-950"
                                : "border-[#D8CBB8] bg-white"
                            }`}
                          >
                            {PRODUCTION_STATIONS_ORDER.map((st) => (
                              <option key={st} value={st}>
                                {STATION_NAME_AR[st]}
                                {st === recommendedPlan.suggestedTargetStation
                                  ? " (موصى بها)"
                                  : ""}
                              </option>
                            ))}
                          </select>

                          {targetValidation.hasSkippedEarlierDefects && (
                            <div
                              data-testid="rework-skip-defect-warning"
                              className="space-y-2 rounded-xl border border-rose-400 bg-rose-50 p-2.5 text-[11px] font-bold text-rose-900 dark:border-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
                            >
                              <div className="flex items-start gap-1.5">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{targetValidation.warningMessageAr}</span>
                              </div>
                              <label className="flex cursor-pointer items-center gap-2 font-extrabold">
                                <input
                                  type="checkbox"
                                  checked={Boolean(
                                    overrideAcceptedByInspection[
                                      activeInspection.inspectionCode
                                    ]
                                  )}
                                  onChange={(e) =>
                                    setOverrideAcceptedByInspection((prev) => ({
                                      ...prev,
                                      [activeInspection.inspectionCode]:
                                        e.target.checked,
                                    }))
                                  }
                                  className="h-4 w-4 accent-rose-600"
                                />
                                <span>
                                  أؤكد اعتماد هذه المحطة كاستثناء موثق مع العلم
                                  بالتنبيه
                                </span>
                              </label>
                            </div>
                          )}

                          <label className="block text-[11px] font-bold">
                            سبب / وصف خطة إعادة العمل:
                            <input
                              type="text"
                              data-testid="input-rework-plan-reason"
                              value={
                                reworkReasonByInspection[
                                  activeInspection.inspectionCode
                                ] ?? ""
                              }
                              onChange={(e) =>
                                setReworkReasonByInspection((prev) => ({
                                  ...prev,
                                  [activeInspection.inspectionCode]:
                                    e.target.value,
                                }))
                              }
                              placeholder={`معالجة العيوب بدءاً من ${STATION_NAME_AR[chosenTargetStation]}...`}
                              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-normal ${
                                darkMode
                                  ? "border-stone-700 bg-stone-950"
                                  : "border-[#D8CBB8] bg-white"
                              }`}
                            />
                          </label>
                        </div>

                        {/* Visual Future Rework Route Diagram (Section 22) */}
                        <ReworkRouteVisualizer
                          targetStation={chosenTargetStation}
                          routeSteps={plannedRouteSteps}
                          isFuturePlan={true}
                          darkMode={darkMode}
                        />

                        {uncheckedItems.length > 0 && (
                          <div className="rounded-xl border border-amber-400/70 bg-amber-50 p-2.5 text-[11px] font-bold text-amber-950">
                            أكمل تقييم البنود المتبقية ({uncheckedItems.length})
                            لتفعيل إغلاق التقرير بالرفض.
                          </div>
                        )}

                        {/* Two Clear Reject Actions */}
                        <div className="space-y-2">
                          <button
                            type="button"
                            disabled={
                              busy ||
                              !roleMeta.canInspectAndDecide ||
                              evaluatedCount < 6
                            }
                            data-testid="btn-fail-route-rework"
                            onClick={() =>
                              void handleFailInspection(
                                "APPROVE_AND_ROUTE_REWORK"
                              )
                            }
                            className="flex min-h-[58px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 text-xs font-black text-white shadow-md shadow-rose-900/20 hover:bg-rose-700 disabled:opacity-45 sm:text-sm"
                          >
                            <RotateCcw className="h-4 w-4 shrink-0" />
                            <span>
                              تسجيل عدم المطابقة وإحالة الباب إلى{" "}
                              {STATION_NAME_AR[chosenTargetStation]}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              busy ||
                              !roleMeta.canInspectAndDecide ||
                              evaluatedCount < 6
                            }
                            data-testid="btn-fail-quality-hold"
                            onClick={() =>
                              void handleFailInspection("HOLD_PENDING_DECISION")
                            }
                            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-2 border-amber-500 bg-amber-50 px-4 text-xs font-extrabold text-amber-950 hover:bg-amber-100 disabled:opacity-45 dark:bg-amber-950/40 dark:text-amber-200"
                          >
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            <span>
                              تسجيل عدم المطابقة وحجز الباب بانتظار قرار المعالجة
                            </span>
                          </button>
                        </div>

                        <p className="rounded-xl bg-stone-100 px-3 py-2 text-[10.5px] font-semibold text-stone-600 dark:bg-stone-900 dark:text-stone-400">
                          ملاحظة: رفض جودة وحدة الباب لا يحوّل حالة الطلب التجاري
                          إلى «مرفوض»، ويحتفظ الباب بمعرفه وتاريخه بالكامل.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {/* Recent Audit Events Mini-Feed */}
                <div className="border-t border-stone-200/80 pt-3 dark:border-stone-800">
                  <div className="mb-2 flex items-center justify-between text-xs font-black">
                    <span>آخر أحداث الجودة</span>
                    <span className="font-mono text-[10.5px] text-stone-500">
                      {workspace.events.length} حدث
                    </span>
                  </div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {workspace.events.slice(0, 6).map((ev) => (
                      <div
                        key={ev.eventCode}
                        className={`rounded-xl border px-2.5 py-2 text-[11px] ${subtleCls}`}
                      >
                        <div className="flex items-center justify-between gap-1 font-bold">
                          <span className="truncate">{ev.eventLabelAr}</span>
                          <span dir="ltr" className="font-mono text-[10px] text-[#0E6B4E] dark:text-emerald-400">
                            {ev.doorCode}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[10px] text-stone-500">
                          <span>{ev.actorName}</span>
                          <span>{formatRiyadhDateTime(ev.occurredAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </aside>
            </div>
          ) : (
            /* TAB 2: REWORK ANALYTICS & QUALITY INTELLIGENCE */
            <QualityAnalyticsTab
              inspections={workspace.inspections}
              defects={workspace.defects}
              reworkPlans={workspace.reworkPlans}
              defectReasonCatalog={liveDefectCatalog}
              nowMs={nowMs}
              darkMode={darkMode}
              onInspectDoor={(doorCode) => {
                setSelectedDoorCode(doorCode);
                setActiveTab("inspect");
              }}
              onNotify={notify}
            />
          )}
        </main>

      {/* Modals & Drawers */}
      <InspectionSuccessOverlay
        summary={passSuccessSummary}
        hasNextDoor={qualityQueue.length > 0}
        onContinueNext={() => {
          setPassSuccessSummary(null);
          if (qualityQueue[0]) {
            setSelectedDoorCode(qualityQueue[0].door.doorCode);
          }
        }}
        onDismiss={() => {
          setPassSuccessSummary(null);
          if (qualityQueue[0]) {
            setSelectedDoorCode(qualityQueue[0].door.doorCode);
          }
        }}
      />

      <DoorInspectionHistoryDrawer
        open={historyDrawerOpen}
        door={selectedDoor}
        inspections={selectedDoorInspections}
        reworkPlans={selectedDoorReworkPlans}
        events={workspace.events}
        darkMode={darkMode}
        onClose={() => setHistoryDrawerOpen(false)}
      />

      <QualityDemoToolsDrawer
        open={demoToolsOpen}
        darkMode={darkMode}
        busy={busy}
        canImportJson={roleMeta.canImportJson}
        canUseDemoTools={roleMeta.canUseDemoTools}
        reworkDoors={reworkDoors}
        onClose={() => setDemoToolsOpen(false)}
        onSelectDoor={(code) => {
          setActiveTab("inspect");
          setSelectedDoorCode(code);
        }}
        onSwitchToAnalytics={() => setActiveTab("analytics")}
        onSimulateCompleteRework={handleSimulateCompleteRework}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onResetDemoData={handleResetDemo}
      />

      {/* Fixed Bottom-Left Toasts (ZERO layout shift!) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            data-testid={`quality-toast-${t.kind}`}
            className={`pointer-events-auto rounded-2xl border px-4 py-3 text-xs font-extrabold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-600 bg-[#0E6B4E] text-white"
                : t.kind === "warn"
                  ? "border-amber-500 bg-amber-100 text-amber-950"
                  : "border-rose-600 bg-rose-600 text-white"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
