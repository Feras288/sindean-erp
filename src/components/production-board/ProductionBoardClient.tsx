"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Filter,
  Flame,
  FlaskConical,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PauseCircle,
  PinOff,
  Play,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
} from "@/components/ui";
import {
  COLOR_SWATCH_META,
  INTERSTATION_QUEUE_TARGETS,
  MODEL_LABEL_AR,
  PRODUCTION_BOARD_ROLES,
  PRODUCTION_STATIONS_ORDER,
  QUEUE_TARGET_LABEL_AR,
} from "@/domain/production-board/config";
import {
  computeAllStationMetrics,
  computeInterstationQueueMetrics,
  computeProductionAlerts,
  computeProductionOverview,
  enrichProductionDoors,
  filterProductionDoors,
  formatRiyadhClock,
  formatShortMinutesAr,
} from "@/domain/production-board/engine";
import {
  PRODUCTION_BOARD_SCHEMA_VERSION,
  type DoorColorCode,
  type DoorModelCode,
  type EnrichedProductionDoor,
  type ProductionAlertItem,
  type ProductionBoardFilterState,
  type ProductionBoardRoleKey,
  type ProductionBoardWorkspaceResponse,
  type ProductionStationCode,
} from "@/domain/production-board/types";
import { DoorJourneyDrawer } from "./DoorJourneyDrawer";
import { DoorProductionCard } from "./DoorProductionCard";
import {
  ProductionBoardAuxModals,
  ProductionSimulationDrawer,
} from "./ProductionModalsAndSimPanel";

interface ProductionBoardClientProps {
  initialWorkspace: ProductionBoardWorkspaceResponse;
  initialOrderId?: string | null;
  initialDoorId?: string | null;
  initialWallboard?: boolean;
}

type MobileLaneKey =
  | `station:${ProductionStationCode}`
  | `queue:${ProductionStationCode}`
  | "quality_queue"
  | "ready";

interface ToastMessage {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

const ANTI_DRAG_TOAST_AR =
  "تحديث مرحلة الباب يتم عبر تسجيل العملية في محطة العمل، وليس عبر نقل البطاقة.";

export function ProductionBoardClient({
  initialWorkspace,
  initialOrderId = null,
  initialDoorId = null,
  initialWallboard = false,
}: ProductionBoardClientProps) {
  const [workspace, setWorkspace] =
    useState<ProductionBoardWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<ProductionBoardRoleKey>(initialWorkspace.role);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [wallboardMode, setWallboardMode] = useState(initialWallboard);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(false);
  const [autoSimRunning, setAutoSimRunning] = useState(false);
  const [busy, setBusy] = useState(false);

  // Deterministic initial timestamp matching SSR payload to guarantee zero hydration mismatch
  const [nowMs, setNowMs] = useState<number>(() => {
    const parsed = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(parsed) ? parsed : 1795400000000;
  });

  // Filters
  const [filters, setFilters] = useState<ProductionBoardFilterState>(() => {
    const matchedOrder =
      initialOrderId &&
      initialWorkspace.availableOrders.some(
        (o) => o.orderCode.toLowerCase() === initialOrderId.trim().toLowerCase()
      )
        ? initialWorkspace.availableOrders.find(
            (o) => o.orderCode.toLowerCase() === initialOrderId.trim().toLowerCase()
          )?.orderCode ?? "ALL"
        : "ALL";
    return {
      orderCode: matchedOrder,
      modelCode: "ALL",
      colorCode: "ALL",
      problemsOnly: false,
      searchQuery: "",
    };
  });

  // Order highlighting (hover/focus + touch/click pin)
  const [hoveredOrderCode, setHoveredOrderCode] = useState<string | null>(null);
  const [pinnedOrderCode, setPinnedOrderCode] = useState<string | null>(null);

  // Mobile single-lane selector (real viewport detection so DOM never duplicates door cards!)
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileLane, setMobileLane] = useState<MobileLaneKey>("station:AUTO_LINE");

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  // Drawers & Modals
  const [selectedDoorCode, setSelectedDoorCode] = useState<string | null>(() => {
    if (!initialDoorId) return null;
    const found = initialWorkspace.doors.find(
      (d) => d.doorCode.toLowerCase() === initialDoorId.trim().toLowerCase()
    );
    return found?.doorCode ?? null;
  });
  const [simDrawerOpen, setSimDrawerOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [queueModalTarget, setQueueModalTarget] =
    useState<ProductionStationCode | null>(null);
  const [exceptionModalState, setExceptionModalState] = useState<{
    doorCode: string;
    kind: "late" | "stale";
  } | null>(null);
  const [focusedStationPulse, setFocusedStationPulse] = useState<string | null>(null);

  // Toast
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boardScrollRef = useRef<HTMLDivElement | null>(null);
  const autoScrollPauseUntilRef = useRef<number>(0);
  const autoScrollDirRef = useRef<number>(-1); // RTL horizontal scroll direction

  const notify = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), kind, text });
      toastTimerRef.current = setTimeout(() => setToast(null), 4600);
    },
    []
  );

  // 1-second timestamp-driven live clock + visibilitychange resync (accurate even after tab sleep!)
  useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    syncClock();
    const timer = setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Cleanup toast timer
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const roleMeta = PRODUCTION_BOARD_ROLES[role];

  // Fetch workspace on role switch (real server-side RBAC enforcement!)
  const handleRoleChange = useCallback(
    async (nextRole: ProductionBoardRoleKey) => {
      setRole(nextRole);
      setAutoSimRunning(false);
      setBusy(true);
      try {
        const res = await fetch(
          `/api/production-board?role=${encodeURIComponent(nextRole)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as
          | ProductionBoardWorkspaceResponse
          | { error?: string };
        if (!res.ok || !("doors" in data)) {
          notify(
            "error",
            ("error" in data && data.error) || "تعذر تحديث صلاحيات الدور."
          );
          return;
        }
        setWorkspace(data);
        setSelectedDoorCode(null);
        setSimDrawerOpen(false);
        setImportOpen(false);
        setConfigOpen(false);
        notify(
          "success",
          `تم التبديل إلى دور «${PRODUCTION_BOARD_ROLES[nextRole].titleAr}».`
        );
      } catch {
        notify("error", "تعذر الاتصال بالخادم لتحديث الدور.");
      } finally {
        setBusy(false);
      }
    },
    [notify]
  );

  // Execute action via POST /api/production-board/actions
  const executeAction = useCallback(
    async (payload: Record<string, unknown>, silent = false): Promise<boolean> => {
      setBusy(true);
      try {
        const res = await fetch("/api/production-board/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, role }),
        });
        const data = (await res.json()) as {
          workspace?: ProductionBoardWorkspaceResponse;
          messageAr?: string;
          error?: string;
        };
        if (!res.ok || !data.workspace) {
          notify("error", data.error ?? "تعذر تنفيذ الإجراء التشغيلي.");
          return false;
        }
        setWorkspace(data.workspace);
        setNowMs(Date.now());
        if (!silent && data.messageAr) {
          notify("success", data.messageAr);
        }
        return true;
      } catch {
        notify("error", "تعذر الاتصال بخادم الإنتاج.");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [notify, role]
  );

  // Auto-Simulation tick every 7 seconds when enabled
  useEffect(() => {
    if (!autoSimRunning || !roleMeta.canUseSimulationTools) return;
    const id = setInterval(() => {
      void executeAction({ action: "SIM_AUTO_TICK" }, false);
    }, 7000);
    return () => clearInterval(id);
  }, [autoSimRunning, executeAction, roleMeta.canUseSimulationTools]);

  // Wallboard Mode enter/exit with graceful Fullscreen API fallback + Escape listener
  const enterWallboard = useCallback(async () => {
    setWallboardMode(true);
    setSimDrawerOpen(false);
    setImportOpen(false);
    setConfigOpen(false);
    try {
      if (
        typeof document !== "undefined" &&
        document.documentElement?.requestFullscreen &&
        !document.fullscreenElement
      ) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      notify(
        "warn",
        "تم تفعيل وضع شاشة الحائط داخل النافذة (وضع ملء الشاشة التلقائي مقيد من المتصفح)."
      );
    }
  }, [notify]);

  const exitWallboard = useCallback(async () => {
    setWallboardMode(false);
    setAutoScrollEnabled(false);
    try {
      if (
        typeof document !== "undefined" &&
        document.fullscreenElement &&
        document.exitFullscreen
      ) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen exit failures
    }
  }, []);

  useEffect(() => {
    if (!wallboardMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !selectedDoorCode) {
        void exitWallboard();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exitWallboard, selectedDoorCode, wallboardMode]);

  // Wallboard Auto-Scroll (pauses on interaction, drawer open, or prefers-reduced-motion)
  useEffect(() => {
    if (!wallboardMode || !autoScrollEnabled) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const el = boardScrollRef.current;
    if (!el) return;

    const pauseInteraction = () => {
      autoScrollPauseUntilRef.current = Date.now() + 8000;
    };

    el.addEventListener("pointerdown", pauseInteraction, { passive: true });
    el.addEventListener("wheel", pauseInteraction, { passive: true });
    el.addEventListener("touchstart", pauseInteraction, { passive: true });

    const intervalId = setInterval(() => {
      if (selectedDoorCode) return;
      if (Date.now() < autoScrollPauseUntilRef.current) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 12) return;

      const prev = el.scrollLeft;
      el.scrollLeft = prev + autoScrollDirRef.current * 2;
      if (Math.abs(el.scrollLeft - prev) < 0.5) {
        autoScrollDirRef.current = -autoScrollDirRef.current;
      }
    }, 45);

    return () => {
      clearInterval(intervalId);
      el.removeEventListener("pointerdown", pauseInteraction);
      el.removeEventListener("wheel", pauseInteraction);
      el.removeEventListener("touchstart", pauseInteraction);
    };
  }, [autoScrollEnabled, selectedDoorCode, wallboardMode]);

  // Derived domain evaluations (Single Source of Truth!)
  const allEnriched = useMemo(
    () => enrichProductionDoors(workspace.doors, nowMs, workspace.config),
    [workspace.doors, nowMs, workspace.config]
  );

  const filteredEnriched = useMemo(
    () => filterProductionDoors(allEnriched, filters),
    [allEnriched, filters]
  );

  const isFiltered =
    filters.orderCode !== "ALL" ||
    filters.modelCode !== "ALL" ||
    filters.colorCode !== "ALL" ||
    filters.problemsOnly ||
    filters.searchQuery.trim().length > 0;

  // Metrics & Overview always computed on full board scope so factory KPIs & bottlenecks remain truthful
  const stationMetrics = useMemo(
    () => computeAllStationMetrics(allEnriched, workspace.config),
    [allEnriched, workspace.config]
  );
  const stationMetricsMap = useMemo(
    () =>
      Object.fromEntries(stationMetrics.map((m) => [m.stationCode, m])) as Record<
        ProductionStationCode,
        (typeof stationMetrics)[number]
      >,
    [stationMetrics]
  );

  const queueMetrics = useMemo(
    () => computeInterstationQueueMetrics(allEnriched, workspace.config),
    [allEnriched, workspace.config]
  );
  const queueMetricsMap = useMemo(
    () =>
      Object.fromEntries(
        queueMetrics.map((q) => [q.targetStationCode, q])
      ) as Record<ProductionStationCode, (typeof queueMetrics)[number]>,
    [queueMetrics]
  );

  const overview = useMemo(
    () => computeProductionOverview(allEnriched, stationMetrics),
    [allEnriched, stationMetrics]
  );

  const alerts = useMemo(
    () => computeProductionAlerts(allEnriched, stationMetrics),
    [allEnriched, stationMetrics]
  );

  // Grouping helpers (strictly single-location per door!)
  const sortCards = useCallback((list: EnrichedProductionDoor[]) => {
    return [...list].sort((a, b) => {
      const score = (e: EnrichedProductionDoor) =>
        (e.flags.isStopped ? 50 : 0) +
        (e.flags.isRework ? 35 : 0) +
        (e.flags.isTimeOverrun ? 25 : 0) +
        (e.flags.isLate ? 15 : 0) +
        (e.flags.isStale ? 10 : 0);
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return Date.parse(a.door.enteredLocationAt) - Date.parse(b.door.enteredLocationAt);
    });
  }, []);

  const groupDoors = useCallback(
    (items: EnrichedProductionDoor[]) => {
      const stations: Record<ProductionStationCode, EnrichedProductionDoor[]> = {
        CLADDING: [],
        CUTTING: [],
        AUTO_LINE: [],
        FRAMES: [],
        PACKAGING: [],
      };
      const queues: Record<ProductionStationCode, EnrichedProductionDoor[]> = {
        CLADDING: [],
        CUTTING: [],
        AUTO_LINE: [],
        FRAMES: [],
        PACKAGING: [],
      };
      const qualityQueue: EnrichedProductionDoor[] = [];
      const ready: EnrichedProductionDoor[] = [];
      const preproduction: EnrichedProductionDoor[] = [];

      for (const e of items) {
        if (e.door.locationKind === "station" && e.door.locationStation) {
          stations[e.door.locationStation].push(e);
        } else if (
          e.door.locationKind === "interstation_queue" &&
          e.door.locationStation
        ) {
          queues[e.door.locationStation].push(e);
        } else if (
          e.door.locationKind === "quality_queue" ||
          e.door.locationKind === "quality_hold"
        ) {
          qualityQueue.push(e);
        } else if (e.door.locationKind === "ready") {
          ready.push(e);
        } else if (e.door.locationKind === "preproduction_queue") {
          preproduction.push(e);
        }
      }

      for (const code of PRODUCTION_STATIONS_ORDER) {
        stations[code] = sortCards(stations[code]);
        queues[code] = [...queues[code]].sort(
          (a, b) =>
            Date.parse(a.door.enteredLocationAt) -
            Date.parse(b.door.enteredLocationAt)
        );
      }

      return {
        stations,
        queues,
        qualityQueue: sortCards(qualityQueue),
        ready: [...ready].sort(
          (a, b) =>
            Date.parse(b.door.enteredLocationAt) -
            Date.parse(a.door.enteredLocationAt)
        ),
        preproduction,
      };
    },
    [sortCards]
  );

  const visibleGroups = useMemo(
    () => groupDoors(filteredEnriched),
    [filteredEnriched, groupDoors]
  );
  const totalGroups = useMemo(
    () => groupDoors(allEnriched),
    [allEnriched, groupDoors]
  );

  // Order Highlighting summary (pinned takes precedence over hover)
  const effectiveHighlightedOrder = pinnedOrderCode ?? hoveredOrderCode;
  const highlightedOrderSummary = useMemo(() => {
    if (!effectiveHighlightedOrder) return null;
    const doorsOfOrder = allEnriched.filter(
      (e) => e.door.orderCode === effectiveHighlightedOrder
    );
    if (doorsOfOrder.length === 0) return null;
    const readyCount = doorsOfOrder.filter((e) => e.door.locationKind === "ready").length;
    const followUpCount = doorsOfOrder.length - readyCount;
    return {
      orderCode: effectiveHighlightedOrder,
      customerName: doorsOfOrder[0]?.door.customerName ?? "",
      total: doorsOfOrder.length,
      ready: readyCount,
      followUp: followUpCount,
      isPinned: pinnedOrderCode === effectiveHighlightedOrder,
    };
  }, [allEnriched, effectiveHighlightedOrder, pinnedOrderCode]);

  const selectedDoorItem = useMemo(
    () =>
      selectedDoorCode
        ? allEnriched.find((e) => e.door.doorCode === selectedDoorCode) ?? null
        : null,
    [allEnriched, selectedDoorCode]
  );

  const exceptionModalData = useMemo(() => {
    if (!exceptionModalState) return null;
    const found = allEnriched.find(
      (e) => e.door.doorCode === exceptionModalState.doorCode
    );
    return found ? { item: found, kind: exceptionModalState.kind } : null;
  }, [allEnriched, exceptionModalState]);

  const queueModalData = useMemo(() => {
    if (!queueModalTarget) return null;
    return {
      titleAr: QUEUE_TARGET_LABEL_AR[queueModalTarget],
      doors: totalGroups.queues[queueModalTarget],
    };
  }, [queueModalTarget, totalGroups.queues]);

  const handleTogglePinOrder = useCallback((orderCode: string) => {
    setPinnedOrderCode((prev) => (prev === orderCode ? null : orderCode));
  }, []);

  const handleDragBlocked = useCallback(() => {
    notify("warn", ANTI_DRAG_TOAST_AR);
  }, [notify]);

  const scrollToLane = useCallback((laneTestId: string, mobileKey?: MobileLaneKey) => {
    if (mobileKey) setMobileLane(mobileKey);
    setFocusedStationPulse(laneTestId);
    setTimeout(() => setFocusedStationPulse(null), 2400);
    const el = document.querySelector(`[data-testid="${laneTestId}"]`);
    if (el && "scrollIntoView" in el) {
      el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, []);

  const handleAlertClick = useCallback(
    (alert: ProductionAlertItem) => {
        if (alert.targetDoorCode) {
        setSelectedDoorCode(alert.targetDoorCode);
        return;
      }
      if (alert.targetStationCode === "QUALITY_CHECK") {
        scrollToLane("col-quality-queue", "quality_queue");
      } else if (alert.targetStationCode) {
        scrollToLane(
          `station-col-${alert.targetStationCode}`,
          `station:${alert.targetStationCode}`
        );
      }
    },
    [scrollToLane]
  );

  const handleExportJson = useCallback(() => {
    const payload = {
      schemaVersion: PRODUCTION_BOARD_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      sourceScreen: "10-production-board",
      config: workspace.config,
      doors: workspace.doors,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-production-board-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("success", "تم تصدير لقطة لوحة الإنتاج الكاملة بصيغة JSON.");
  }, [notify, workspace.config, workspace.doors]);

  const clearAllFilters = useCallback(() => {
    setFilters({
      orderCode: "ALL",
      modelCode: "ALL",
      colorCode: "ALL",
      problemsOnly: false,
      searchQuery: "",
    });
    setPinnedOrderCode(null);
  }, []);

  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);

  const isDarkSurface = darkMode || wallboardMode;
  const pageBg = wallboardMode
    ? "bg-[#0D0B09] text-stone-100"
    : darkMode
      ? "bg-[#12100E] text-stone-100"
      : "bg-[#F6F3EE] text-[#171412]";
  const cardSurface = isDarkSurface
    ? "border-stone-800 bg-[#191613]"
    : "border-[#E3D9CB] bg-white";
  const inputSurface = isDarkSurface
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  // Mobile lane list for < md viewport (zero page horizontal overflow!)
  const mobileLaneTabs: Array<{
    key: MobileLaneKey;
    labelAr: string;
    count: number;
    accent?: "bottleneck" | "qc" | "ready";
  }> = [
    {
      key: "station:CLADDING",
      labelAr: "1. التلبيس",
      count: visibleGroups.stations.CLADDING.length,
      accent:
        stationMetricsMap.CLADDING.pressureLevel === "bottleneck"
          ? "bottleneck"
          : undefined,
    },
    {
      key: "queue:CUTTING",
      labelAr: "طابور القص",
      count: visibleGroups.queues.CUTTING.length,
    },
    {
      key: "station:CUTTING",
      labelAr: "2. القص",
      count: visibleGroups.stations.CUTTING.length,
      accent:
        stationMetricsMap.CUTTING.pressureLevel === "bottleneck"
          ? "bottleneck"
          : undefined,
    },
    {
      key: "queue:AUTO_LINE",
      labelAr: "طابور الخط الآلي",
      count: visibleGroups.queues.AUTO_LINE.length,
    },
    {
      key: "station:AUTO_LINE",
      labelAr: "3. الخط الآلي",
      count: visibleGroups.stations.AUTO_LINE.length,
      accent:
        stationMetricsMap.AUTO_LINE.pressureLevel === "bottleneck"
          ? "bottleneck"
          : undefined,
    },
    {
      key: "queue:FRAMES",
      labelAr: "طابور الحلوق",
      count: visibleGroups.queues.FRAMES.length,
    },
    {
      key: "station:FRAMES",
      labelAr: "4. الحلوق",
      count: visibleGroups.stations.FRAMES.length,
      accent:
        stationMetricsMap.FRAMES.pressureLevel === "bottleneck"
          ? "bottleneck"
          : undefined,
    },
    {
      key: "queue:PACKAGING",
      labelAr: "طابور التغليف",
      count: visibleGroups.queues.PACKAGING.length,
    },
    {
      key: "station:PACKAGING",
      labelAr: "5. التغليف",
      count: visibleGroups.stations.PACKAGING.length,
      accent:
        stationMetricsMap.PACKAGING.pressureLevel === "bottleneck"
          ? "bottleneck"
          : undefined,
    },
    {
      key: "quality_queue",
      labelAr: "فحص الجودة",
      count: visibleGroups.qualityQueue.length,
      accent: "qc",
    },
    {
      key: "ready",
      labelAr: "جاهز",
      count: visibleGroups.ready.length,
      accent: "ready",
    },
  ];

  const renderStationColumn = (stationCode: ProductionStationCode, isMobile = false) => {
    const meta = stationMetricsMap[stationCode];
    const visDoors = visibleGroups.stations[stationCode];
    const totDoors = totalGroups.stations[stationCode];
    const isBottleneck = meta.pressureLevel === "bottleneck";
    const isElevated = meta.pressureLevel === "elevated";
    const isPulsed = focusedStationPulse === `station-col-${stationCode}`;

    return (
      <section
        key={stationCode}
        data-testid={`station-col-${stationCode}`}
        data-pressure={meta.pressureLevel}
        className={`flex shrink-0 flex-col rounded-2xl border transition-all ${
          isMobile
            ? "w-full"
            : wallboardMode
              ? "w-[330px]"
              : "w-[276px]"
        } ${
          isPulsed
            ? "border-[#D19A5E] ring-2 ring-[#D19A5E]"
            : isBottleneck
              ? isDarkSurface
                ? "border-rose-500/80 bg-[#1F1514]"
                : "border-rose-400 bg-rose-50/35"
              : isElevated
                ? isDarkSurface
                  ? "border-amber-500/60 bg-[#1D1913]"
                  : "border-amber-300 bg-amber-50/25"
                : cardSurface
        }`}
      >
        {/* Rich Station Header */}
        <header
          className={`space-y-2 border-b p-3 ${
            isDarkSurface ? "border-stone-800" : "border-[#EAE2D6]"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#0E6B4E] font-mono text-[11px] font-black text-white">
                  {meta.config.stepOrder}
                </span>
                <h2
                  className={`font-black tracking-tight ${
                    wallboardMode ? "text-lg text-white" : "text-sm"
                  }`}
                >
                  {meta.config.nameAr}
                </h2>
              </div>
              {!wallboardMode && (
                <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-stone-500 dark:text-stone-400">
                  <Users className="h-3 w-3 shrink-0 text-[#B87A3D]" />
                  <span className="truncate">
                    {meta.config.leadWorkerAr} ({meta.config.activeWorkersCount} فنيين)
                  </span>
                </div>
              )}
            </div>

            <div className="text-left">
              <div
                data-testid={`station-count-${stationCode}`}
                className={`rounded-xl px-2.5 py-1 font-mono font-black ${
                  isBottleneck
                    ? "bg-rose-600 text-white"
                    : isDarkSurface
                      ? "bg-stone-800 text-white"
                      : "bg-[#171412] text-white"
                } ${wallboardMode ? "text-base" : "text-xs"}`}
              >
                {isFiltered ? `${visDoors.length}/${totDoors.length}` : totDoors.length}
              </div>
              <div className="mt-0.5 text-[9.5px] text-stone-500">
                قدرة {meta.config.referenceCapacity}
              </div>
            </div>
          </div>

          {/* Running / Stopped / Completed-Only Average vs Reference */}
          <div className="flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
            <div className="flex items-center gap-1.5">
              <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-bold text-[#0E6B4E] dark:text-emerald-300">
                جارٍ: {meta.runningCount}
              </span>
              {meta.stoppedCount > 0 && (
                <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 font-extrabold text-rose-700 dark:text-rose-300">
                  متوقف: {meta.stoppedCount}
                </span>
              )}
              {meta.reworkCount > 0 && (
                <span className="rounded-md bg-purple-500/15 px-1.5 py-0.5 font-extrabold text-purple-800 dark:text-purple-300">
                  إعادة: {meta.reworkCount}
                </span>
              )}
            </div>

            <div
              data-testid={`station-avg-${stationCode}`}
              className="font-mono text-[10px] font-bold text-stone-500 dark:text-stone-400"
              title="متوسط مدة العمليات المكتملة فعلياً فقط مقارنة بالمدة المرجعية"
            >
              {meta.avgCompletedMinutes !== null ? (
                <span>
                  متوسط {meta.avgCompletedMinutes}د / {meta.config.referenceMinutes}د{" "}
                  {meta.variancePct !== null && (
                    <strong
                      className={
                        meta.variancePct > 10
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#0E6B4E] dark:text-emerald-400"
                      }
                    >
                      ({meta.variancePct > 0 ? `+${meta.variancePct}%` : `${meta.variancePct}%`})
                    </strong>
                  )}
                </span>
              ) : (
                <span>لا توجد بيانات كافية</span>
              )}
            </div>
          </div>

          {/* Data-Driven Bottleneck Alert Ribbon */}
          {isBottleneck && (
            <div
              data-testid={`bottleneck-badge-${stationCode}`}
              className="flex items-start gap-1.5 rounded-xl border border-rose-500/50 bg-rose-600/15 px-2.5 py-1.5 text-[10.5px] font-extrabold text-rose-800 dark:text-rose-200"
            >
              <Flame className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <div>احتمال اختناق تشغيلي</div>
                {!wallboardMode && meta.bottleneckReasonAr && (
                  <p className="mt-0.5 text-[10px] font-medium opacity-90">
                    {meta.bottleneckReasonAr}
                  </p>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Station Doors List */}
        <div className="flex-1 space-y-2.5 p-2.5">
          {visDoors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 px-3 py-8 text-center text-[11px] text-stone-400 dark:border-stone-700">
              {isFiltered
                ? "لا توجد أبواب مطابقة للفلتر في هذه المحطة."
                : "لا توجد أبواب قيد التشغيل في هذه المحطة حالياً."}
            </div>
          ) : (
            visDoors.map((item) => (
              <DoorProductionCard
                key={item.door.doorCode}
                item={item}
                wallboardMode={wallboardMode}
                darkMode={darkMode}
                highlightedOrderCode={effectiveHighlightedOrder}
                pinnedOrderCode={pinnedOrderCode}
                onHoverOrder={setHoveredOrderCode}
                onTogglePinOrder={handleTogglePinOrder}
                onSelectDoor={setSelectedDoorCode}
                onInspectException={(doorCode, kind) =>
                  setExceptionModalState({ doorCode, kind })
                }
                onDragAttemptBlocked={handleDragBlocked}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  const renderQueueLane = (targetStation: ProductionStationCode, isMobile = false) => {
    const qMeta = queueMetricsMap[targetStation];
    const visDoors = visibleGroups.queues[targetStation];
    const totDoors = totalGroups.queues[targetStation];

    return (
      <section
        key={`queue-${targetStation}`}
        data-testid={`queue-col-${targetStation}`}
        className={`flex shrink-0 flex-col rounded-2xl border border-dashed transition-all ${
          isMobile
            ? "w-full"
            : wallboardMode
              ? "w-[224px]"
              : "w-[184px]"
        } ${
          qMeta.isHighPressure
            ? isDarkSurface
              ? "border-amber-500/70 bg-amber-950/20"
              : "border-amber-400 bg-amber-50/50"
            : isDarkSurface
              ? "border-stone-700/80 bg-[#151210]"
              : "border-[#D6CBB8] bg-[#EFE9DF]/70"
        }`}
      >
        <button
          type="button"
          onClick={() => setQueueModalTarget(targetStation)}
          data-testid={`open-queue-modal-${targetStation}`}
          className={`w-full border-b p-2.5 text-right transition hover:bg-black/5 dark:hover:bg-white/5 ${
            isDarkSurface ? "border-stone-800" : "border-[#DFD5C5]"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[11px] font-black text-[#9A6027] dark:text-[#E5B176]">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{qMeta.titleAr}</span>
            </span>
            <span
              data-testid={`queue-count-${targetStation}`}
              className={`rounded-lg px-1.5 py-0.5 font-mono text-[11px] font-black ${
                qMeta.isHighPressure
                  ? "bg-amber-600 text-white"
                  : isDarkSurface
                    ? "bg-stone-800 text-stone-200"
                    : "bg-white text-[#171412]"
              }`}
            >
              {isFiltered ? `${visDoors.length}/${totDoors.length}` : totDoors.length}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-stone-500 dark:text-stone-400">
            <span>أقدم انتظار:</span>
            <span dir="ltr" className="font-mono font-bold">
              {qMeta.count > 0 ? formatShortMinutesAr(qMeta.oldestWaitMs) : "—"}
            </span>
          </div>
        </button>

        <div className="flex-1 space-y-2 p-2">
          {visDoors.length === 0 ? (
            <div className="py-6 text-center text-[10.5px] text-stone-400">
              طابور فارغ
            </div>
          ) : (
            visDoors.map((item) => (
              <DoorProductionCard
                key={item.door.doorCode}
                item={item}
                compactQueue
                wallboardMode={wallboardMode}
                darkMode={darkMode}
                highlightedOrderCode={effectiveHighlightedOrder}
                pinnedOrderCode={pinnedOrderCode}
                onHoverOrder={setHoveredOrderCode}
                onTogglePinOrder={handleTogglePinOrder}
                onSelectDoor={setSelectedDoorCode}
                onInspectException={(doorCode, kind) =>
                  setExceptionModalState({ doorCode, kind })
                }
                onDragAttemptBlocked={handleDragBlocked}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  const renderQualityGateColumn = (isMobile = false) => {
    const visDoors = visibleGroups.qualityQueue;
    const totDoors = totalGroups.qualityQueue;
    const isPulsed = focusedStationPulse === "col-quality-queue";

    return (
      <section
        data-testid="col-quality-queue"
        className={`flex shrink-0 flex-col rounded-2xl border transition-all ${
          isMobile
            ? "w-full"
            : wallboardMode
              ? "w-[290px]"
              : "w-[244px]"
        } ${
          isPulsed
            ? "border-teal-400 ring-2 ring-teal-400"
            : isDarkSurface
              ? "border-teal-700/70 bg-teal-950/20"
              : "border-teal-300 bg-teal-50/45"
        }`}
      >
        <header
          className={`space-y-1.5 border-b p-3 ${
            isDarkSurface ? "border-teal-900/60" : "border-teal-200"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
              <h2
                className={`font-black ${
                  wallboardMode ? "text-base text-white" : "text-sm text-teal-950 dark:text-teal-200"
                }`}
              >
                بانتظار فحص الجودة
              </h2>
            </div>
            <span
              data-testid="quality-queue-count"
              className="rounded-xl bg-teal-700 px-2.5 py-1 font-mono text-xs font-black text-white"
            >
              {isFiltered ? `${visDoors.length}/${totDoors.length}` : totDoors.length}
            </span>
          </div>
          <p className="text-[10px] font-bold text-teal-800 dark:text-teal-300">
            بوابة تحقق مستقلة بعد التغليف (ليست محطة سادسة)
          </p>
        </header>

        <div className="flex-1 space-y-2.5 p-2.5">
          {visDoors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-teal-300/60 px-3 py-8 text-center text-[11px] text-teal-700/70 dark:text-teal-300/70">
              لا توجد أبواب بانتظار فحص الجودة حالياً.
            </div>
          ) : (
            visDoors.map((item) => (
              <DoorProductionCard
                key={item.door.doorCode}
                item={item}
                wallboardMode={wallboardMode}
                darkMode={darkMode}
                highlightedOrderCode={effectiveHighlightedOrder}
                pinnedOrderCode={pinnedOrderCode}
                onHoverOrder={setHoveredOrderCode}
                onTogglePinOrder={handleTogglePinOrder}
                onSelectDoor={setSelectedDoorCode}
                onInspectException={(doorCode, kind) =>
                  setExceptionModalState({ doorCode, kind })
                }
                onDragAttemptBlocked={handleDragBlocked}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  const renderReadyColumn = (isMobile = false) => {
    const visDoors = visibleGroups.ready;
    const totDoors = totalGroups.ready;

    return (
      <section
        data-testid="col-ready"
        className={`flex shrink-0 flex-col rounded-2xl border ${
          isMobile
            ? "w-full"
            : wallboardMode
              ? "w-[295px]"
              : "w-[250px]"
        } ${
          isDarkSurface
            ? "border-emerald-700/70 bg-emerald-950/20"
            : "border-emerald-300 bg-emerald-50/40"
        }`}
      >
        <header
          className={`space-y-1.5 border-b p-3 ${
            isDarkSurface ? "border-emerald-900/60" : "border-emerald-200"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-[#0E6B4E] dark:text-emerald-400" />
              <h2
                className={`font-black ${
                  wallboardMode ? "text-base text-white" : "text-sm text-[#0E6B4E] dark:text-emerald-300"
                }`}
              >
                جاهز للتسليم
              </h2>
            </div>
            <span
              data-testid="ready-column-count"
              className="rounded-xl bg-[#0E6B4E] px-2.5 py-1 font-mono text-xs font-black text-white"
            >
              {isFiltered ? `${visDoors.length}/${totDoors.length}` : totDoors.length}
            </span>
          </div>
          <p className="text-[10px] font-bold text-[#0E6B4E] dark:text-emerald-300">
            اجتاز الجودة النهائية ولم يُسلّم بعد
          </p>
        </header>

        <div className="flex-1 space-y-2.5 p-2.5">
          {visDoors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-emerald-300/60 px-3 py-8 text-center text-[11px] text-emerald-700/70 dark:text-emerald-300/70">
              لا توجد أبواب جاهزة مطابقة للفلتر.
            </div>
          ) : (
            visDoors.map((item) => (
              <DoorProductionCard
                key={item.door.doorCode}
                item={item}
                wallboardMode={wallboardMode}
                darkMode={darkMode}
                highlightedOrderCode={effectiveHighlightedOrder}
                pinnedOrderCode={pinnedOrderCode}
                onHoverOrder={setHoveredOrderCode}
                onTogglePinOrder={handleTogglePinOrder}
                onSelectDoor={setSelectedDoorCode}
                onInspectException={(doorCode, kind) =>
                  setExceptionModalState({ doorCode, kind })
                }
                onDragAttemptBlocked={handleDragBlocked}
              />
            ))
          )}
        </div>
      </section>
    );
  };

  // Render external role privacy barrier when server enforces `restrictedExternalRole`
  if (workspace.restrictedExternalRole) {
    return (
      <div
        dir="rtl"
        data-testid="production-board-restricted-view"
        className={`min-h-screen overflow-x-hidden ${pageBg}`}
      >
        <div className="mx-auto flex min-h-screen max-w-2xl flex-col items-center justify-center p-6 text-center">
          <div className={`w-full space-y-5 rounded-3xl border p-8 shadow-xl ${cardSurface}`}>
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-[#B87A3D]">
              <Lock className="h-8 w-8" />
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-black">
                لوحة قيادة الإنتاج داخلية لفريق مصنع سنديان فقط
              </h1>
              <p className="text-sm leading-relaxed text-stone-500 dark:text-stone-400">
                {roleMeta.scopeNoticeAr}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href="/track"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#0a553d]"
              >
                <ExternalLink className="h-4 w-4" />
                <span>الانتقال إلى بوابة تتبع الطلبات (/track)</span>
              </Link>
              <button
                type="button"
                data-testid="restricted-switch-back-btn"
                onClick={() => void handleRoleChange("production_manager")}
                className="inline-flex items-center gap-2 rounded-xl border border-stone-300 px-4 py-2.5 text-xs font-bold hover:border-[#B87A3D] dark:border-stone-700"
              >
                <RefreshCw className="h-4 w-4" />
                <span>العودة بدور مدير الإنتاج</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <SindeanAppShell
      activeNavId="production"
      rootTestId="production-board-root"
      rootDataWallboard={wallboardMode ? "true" : "false"}
      fullscreenMode={wallboardMode}
      desktopSidebarBreakpoint="xl"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      rootClassName={
        wallboardMode
          ? `fixed inset-0 z-40 flex min-h-screen flex-col overflow-y-auto overflow-x-hidden ${pageBg}`
          : undefined
      }
      breadcrumbs={[{ label: "لوحة قيادة الإنتاج ومراقبة المحطات" }]}
      headerBadge={
        autoSimRunning ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10.5px] font-extrabold text-amber-800 dark:text-amber-300">
            <Activity className="h-3 w-3 animate-pulse" />
            محاكاة تلقائية نشطة
          </span>
        ) : undefined
      }
      headerSubtitle={
        <>
          توزيع وحدات أبواب WPC عبر المحطات الخمس وطوابير الانتظار وبوابة الجودة — توقيت الرياض{" "}
          <span dir="ltr" className="font-mono font-bold">
            {riyadhClock.timeAr}
          </span>
        </>
      }
      getNavBadge={(item) =>
        item.id === "production" && overview.topBottleneck
          ? { text: "اختناق", tone: "danger" }
          : null
      }
      sidebarFooterCard={
        <div className="rounded-xl border border-white/10 bg-[#221E1B] p-2.5 text-[11px] text-stone-300">
          <div className="font-bold text-[#D19A5E]">{roleMeta.titleAr}</div>
          <div className="truncate text-[10.5px] text-stone-400">
            {roleMeta.actorName}
          </div>
        </div>
      }
      roleSwitcher={{
        value: role,
        disabled: busy,
        testId: "production-role-select",
        ariaLabel: "دور المستخدم الحالي",
        onChange: (next) =>
          void handleRoleChange(next as ProductionBoardRoleKey),
        options: Object.values(PRODUCTION_BOARD_ROLES).map((r) => ({
          value: r.key,
          labelAr: r.titleAr,
          shortLabelAr: r.titleAr,
          actorName: r.actorName,
        })),
      }}
      notifications={{
        localTitleAr: "تنبيهات التشغيل",
        scopeRole: role,
        buttonTestId: "production-alerts-btn",
        popoverTestId: "production-alerts-popover",
        localBadgeCount: alerts.length,
        emptyLocalTextAr: "لا توجد تنبيهات حرجة حالياً.",
        localAlerts: alerts.map((al) => ({
          id: al.alertId,
          titleAr: al.titleAr,
          subtitleAr: al.descriptionAr,
          severity: al.severity === "critical" ? "critical" : "warning",
          onClick: () => handleAlertClick(al),
        })),
      }}
      headerActions={
        <button
          type="button"
          data-testid="enter-wallboard-btn"
          onClick={() => void enterWallboard()}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#171412] px-3 text-xs font-extrabold text-white shadow-xs hover:bg-stone-800 dark:bg-[#0E6B4E] dark:hover:bg-[#0a553d] cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">وضع الحائط</span>
        </button>
      }
    >
      {/* WALLBOARD MODE DEDICATED HEADER */}
      {wallboardMode && (
        <header
          data-testid="wallboard-header"
          className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-800 bg-[#151210] px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0E6B4E] text-xl font-black text-white">
              س
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-white">
                مصنع سنديان لأبواب WPC — شاشة مراقبة الإنتاج الحية
              </h1>
              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-400">
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  تحديث لحظي للعدادات
                </span>
                <span>{riyadhClock.dateAr}</span>
                <span
                  dir="ltr"
                  data-testid="wallboard-riyadh-clock"
                  className="font-mono text-sm font-black text-[#E5B176]"
                >
                  {riyadhClock.timeAr}
                </span>
              </div>
            </div>
          </div>

          {/* Compact Non-Sensitive Wallboard KPIs */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
            <span className="rounded-xl bg-stone-800 px-3 py-1.5 text-white">
              النشطة: <strong className="font-mono">{overview.totalActiveDoors}</strong>
            </span>
            <span className="rounded-xl bg-[#0E6B4E]/30 px-3 py-1.5 text-emerald-300">
              تشغيل: <strong className="font-mono">{overview.runningDoors}</strong>
            </span>
            <span className="rounded-xl bg-amber-500/20 px-3 py-1.5 text-amber-300">
              انتظار: <strong className="font-mono">{overview.waitingBetweenStations}</strong>
            </span>
            <span className="rounded-xl bg-teal-500/20 px-3 py-1.5 text-teal-300">
              جودة: <strong className="font-mono">{overview.waitingQualityCheck}</strong>
            </span>
            <span className="rounded-xl bg-emerald-600 px-3 py-1.5 text-white">
              جاهز: <strong className="font-mono">{overview.readyUndelivered}</strong>
            </span>
            {overview.stoppedDoors > 0 && (
              <span className="rounded-xl bg-rose-600 px-3 py-1.5 text-white">
                متوقف: <strong className="font-mono">{overview.stoppedDoors}</strong>
              </span>
            )}
            {overview.topBottleneck && (
              <span className="rounded-xl border border-rose-500 bg-rose-950/70 px-3 py-1.5 text-rose-200">
                اختناق: {overview.topBottleneck.config.nameAr}
              </span>
            )}
          </div>

          {/* Wallboard Controls: Independent Auto-Scroll + Clean Exit */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="wallboard-autoscroll-toggle"
              onClick={() => setAutoScrollEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                autoScrollEnabled
                  ? "border-emerald-500 bg-[#0E6B4E] text-white"
                  : "border-stone-700 bg-stone-900 text-stone-200 hover:border-[#D19A5E]"
              }`}
            >
              <Play className="h-3.5 w-3.5" />
              <span>{autoScrollEnabled ? "إيقاف التمرير التلقائي" : "التمرير التلقائي"}</span>
            </button>
            <button
              type="button"
              data-testid="exit-wallboard-btn"
              onClick={() => void exitWallboard()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-rose-700"
            >
              <Minimize2 className="h-4 w-4" />
              <span>خروج من وضع الحائط</span>
            </button>
          </div>
        </header>
      )}

      {/* Honest Read-Only Notice for station_worker */}
      {!wallboardMode && !roleMeta.canUseSimulationTools && (
        <div
          data-testid="station-worker-readonly-banner"
          className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-[11px] font-bold text-amber-950 sm:mx-6"
        >
          <span>{roleMeta.scopeNoticeAr}</span>
          <Link
            href="/station?station=cutting"
            className="shrink-0 rounded-lg bg-amber-800 px-2.5 py-1 text-[10.5px] font-extrabold text-white"
          >
            فتح شاشة المحطة
          </Link>
        </div>
      )}

      {/* MAIN CONTENT AREA */}
      <main
        className={`w-full min-w-0 max-w-full flex-1 space-y-4 ${
          wallboardMode ? "p-4 sm:p-5" : "p-4 sm:p-6"
        }`}
      >
          {/* UNIFIED PAGE HEADER + OVERVIEW KPI STRIP (hidden in Wallboard) */}
          {!wallboardMode && (
            <>
              <SindeanPageHeader
                title="لوحة قيادة الإنتاج ومراقبة المحطات"
                badges={
                  <>
                    <SindeanStatusBadge tone="bronze" mono>
                      {riyadhClock.timeAr}
                    </SindeanStatusBadge>
                    {overview.topBottleneck && (
                      <SindeanStatusBadge tone="danger">
                        اختناق: {overview.topBottleneck.config.nameAr}
                      </SindeanStatusBadge>
                    )}
                  </>
                }
                description="متابعة توزيع وحدات أبواب WPC لحظياً عبر المحطات الخمس وطوابير الانتظار وبوابة الجودة المستقلة."
                actions={
                  <>
                    {roleMeta.canUseSimulationTools && (
                      <button
                        type="button"
                        data-testid="open-simulation-drawer-btn"
                        onClick={() => setSimDrawerOpen(true)}
                        className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition cursor-pointer ${
                          autoSimRunning
                            ? "border-amber-500 bg-amber-600 text-white"
                            : "border-[#B87A3D]/50 bg-[#B87A3D]/10 text-[#9A6027] hover:bg-[#B87A3D]/20 dark:text-[#E5B176]"
                        }`}
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>محاكاة الأحداث</span>
                      </button>
                    )}

                    {roleMeta.canImportJson && (
                      <button
                        type="button"
                        data-testid="open-import-modal-btn"
                        onClick={() => setImportOpen(true)}
                        title="استيراد JSON"
                        aria-label="استيراد JSON"
                        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5 text-[#B87A3D]" />
                        <span>استيراد</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleExportJson}
                      title="تصدير JSON"
                      aria-label="تصدير JSON"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      <span>تصدير</span>
                    </button>

                    {roleMeta.canEditConfig && (
                      <button
                        type="button"
                        data-testid="open-config-modal-btn"
                        onClick={() => setConfigOpen(true)}
                        title="إعدادات المدد المرجعية وعتبة الركود"
                        aria-label="إعدادات المدد المرجعية وعتبة الركود"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                      >
                        <Settings2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                }
              />

            <section
              aria-label="ملخص حالة الإنتاج"
              data-testid="production-overview-strip"
              className="space-y-2.5"
            >
              {/* Mutually Exclusive Primary Location KPIs (Unified SindeanKpiCard) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <SindeanKpiCard
                  label="إجمالي الأبواب النشطة"
                  value={overview.totalActiveDoors}
                  valueTestId="kpi-total-active"
                  sublabel="موقع واحد لكل باب · دون تكرار"
                  tone="neutral"
                />
                <SindeanKpiCard
                  label="قيد التشغيل بالمحطات"
                  value={overview.runningDoors}
                  valueTestId="kpi-running"
                  sublabel="عمليات جارية فعلياً الآن"
                  tone="emerald"
                />
                <SindeanKpiCard
                  label="منتظرة بين المحطات"
                  value={overview.waitingBetweenStations}
                  valueTestId="kpi-waiting-between"
                  sublabel="في طوابير الانتظار الأربعة"
                  tone="bronze"
                />
                <SindeanKpiCard
                  label="بانتظار فحص الجودة"
                  value={overview.waitingQualityCheck}
                  valueTestId="kpi-waiting-qc"
                  sublabel="بوابة تحقق مستقلة بعد التغليف"
                  tone="teal"
                />
                <SindeanKpiCard
                  label="جاهزة للتسليم"
                  value={overview.readyUndelivered}
                  valueTestId="kpi-ready"
                  sublabel="اجتازت الجودة ولم تُسلّم بعد"
                  tone="emerald"
                />
              </div>

              {/* Separated Overlapping Exception Indicators + Top Bottleneck */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: !f.problemsOnly }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-rose-50 px-3 py-1 font-extrabold text-rose-900 hover:bg-rose-100"
                >
                  <PauseCircle className="h-3.5 w-3.5 text-rose-600" />
                  <span>متوقفة: {overview.stoppedDoors}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: true }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-purple-300 bg-purple-50 px-3 py-1 font-extrabold text-purple-950 hover:bg-purple-100"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-purple-700" />
                  <span>إعادة عمل: {overview.reworkDoors}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: true }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3 py-1 font-extrabold text-red-900 hover:bg-red-100"
                >
                  <AlertOctagon className="h-3.5 w-3.5 text-red-600" />
                  <span>متأخرة تسليم: {overview.lateDoors}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: true }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-extrabold text-amber-950 hover:bg-amber-100"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                  <span>راكدة (&gt;{workspace.config.staleThresholdHours}س): {overview.staleDoors}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: true }))
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-3 py-1 font-extrabold text-orange-950 hover:bg-orange-100"
                >
                  <Clock className="h-3.5 w-3.5 text-orange-600" />
                  <span>تجاوز زمن مرجعي: {overview.overrunDoors}</span>
                </button>

                {overview.topBottleneck && (
                  <button
                    type="button"
                    data-testid="overview-bottleneck-pill"
                    onClick={() =>
                      scrollToLane(
                        `station-col-${overview.topBottleneck!.stationCode}`,
                        `station:${overview.topBottleneck!.stationCode}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3.5 py-1 font-extrabold text-white shadow-xs hover:bg-rose-700"
                  >
                    <Flame className="h-3.5 w-3.5" />
                    <span>
                      احتمال اختناق: {overview.topBottleneck.config.nameAr} (
                      {overview.topBottleneck.queuedBeforeCount} منتظر)
                    </span>
                  </button>
                )}
              </div>
            </section>
            </>
          )}

          {/* FILTERS + SEARCH + ORDER HIGHLIGHT BANNER (hidden in Wallboard) */}
          {!wallboardMode && (
            <section
              aria-label="فلاتر وبحث لوحة الإنتاج"
              className={`space-y-2.5 rounded-2xl border p-3.5 ${cardSurface}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                {/* Search */}
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                  <input
                    type="search"
                    data-testid="production-search-input"
                    value={filters.searchQuery}
                    onChange={(e) =>
                      setFilters((f) => ({ ...f, searchQuery: e.target.value }))
                    }
                    placeholder="ابحث بمعرف الباب (DR-000488)، رقم الطلب، العميل، أو اللون..."
                    className={`w-full rounded-xl border py-2 pl-3 pr-9 text-xs font-semibold ${inputSurface}`}
                  />
                </div>

                {/* Order Filter */}
                <select
                  aria-label="تصفية حسب الطلب"
                  data-testid="filter-order-select"
                  value={filters.orderCode}
                  onChange={(e) =>
                    setFilters((f) => ({ ...f, orderCode: e.target.value }))
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${inputSurface}`}
                >
                  <option value="ALL">جميع الطلبات ({workspace.availableOrders.length})</option>
                  {workspace.availableOrders.map((ord) => (
                    <option key={ord.orderCode} value={ord.orderCode}>
                      {ord.orderCode} — {ord.customerName} ({ord.totalDoors} باب)
                    </option>
                  ))}
                </select>

                {/* Model Filter */}
                <select
                  aria-label="تصفية حسب الموديل"
                  data-testid="filter-model-select"
                  value={filters.modelCode}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      modelCode: e.target.value as DoorModelCode | "ALL",
                    }))
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${inputSurface}`}
                >
                  <option value="ALL">جميع الموديلات</option>
                  {(Object.keys(MODEL_LABEL_AR) as DoorModelCode[]).map((m) => (
                    <option key={m} value={m}>
                      {MODEL_LABEL_AR[m]}
                    </option>
                  ))}
                </select>

                {/* Color Filter */}
                <select
                  aria-label="تصفية حسب اللون"
                  data-testid="filter-color-select"
                  value={filters.colorCode}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      colorCode: e.target.value as DoorColorCode | "ALL",
                    }))
                  }
                  className={`rounded-xl border px-3 py-2 text-xs font-bold ${inputSurface}`}
                >
                  <option value="ALL">جميع الألوان (5)</option>
                  {(Object.keys(COLOR_SWATCH_META) as DoorColorCode[]).map((c) => (
                    <option key={c} value={c}>
                      {COLOR_SWATCH_META[c].nameAr}
                    </option>
                  ))}
                </select>

                {/* Problems Only Toggle */}
                <button
                  type="button"
                  data-testid="filter-problems-only"
                  onClick={() =>
                    setFilters((f) => ({ ...f, problemsOnly: !f.problemsOnly }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                    filters.problemsOnly
                      ? "border-rose-500 bg-rose-600 text-white"
                      : inputSurface
                  }`}
                >
                  <Filter className="h-3.5 w-3.5" />
                  <span>المشكلات فقط</span>
                </button>

                {isFiltered && (
                  <button
                    type="button"
                    data-testid="clear-all-filters-btn"
                    onClick={clearAllFilters}
                    className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:text-stone-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>مسح الفلاتر ({filteredEnriched.length}/{allEnriched.length})</span>
                  </button>
                )}
              </div>

              {/* Pinned Order Highlighting Banner (zero layout shift on hover!) */}
              {highlightedOrderSummary && highlightedOrderSummary.isPinned && (
                <div
                  data-testid="order-highlight-banner"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D19A5E] bg-[#B87A3D]/12 px-3.5 py-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 font-extrabold">
                    <Sparkles className="h-4 w-4 text-[#B87A3D]" />
                    <span>
                      هذا الطلب{" "}
                      <strong dir="ltr" className="font-mono">
                        {highlightedOrderSummary.orderCode}
                      </strong>
                      : {highlightedOrderSummary.total} باباً —{" "}
                      <span className="text-[#0E6B4E] dark:text-emerald-300">
                        {highlightedOrderSummary.ready} جاهزة
                      </span>{" "}
                      — {highlightedOrderSummary.followUp} قيد المتابعة
                    </span>
                    <span className="text-[11px] font-normal text-stone-500">
                      ({highlightedOrderSummary.customerName})
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {filters.orderCode !== highlightedOrderSummary.orderCode && (
                      <button
                        type="button"
                        onClick={() =>
                          setFilters((f) => ({
                            ...f,
                            orderCode: highlightedOrderSummary.orderCode,
                          }))
                        }
                        className="rounded-lg bg-[#0E6B4E] px-2.5 py-1 text-[11px] font-extrabold text-white"
                      >
                        تصفية على هذا الطلب
                      </button>
                    )}
                    <Link
                      href={`/orders/${encodeURIComponent(highlightedOrderSummary.orderCode)}`}
                      className="rounded-lg border border-[#B87A3D]/50 px-2.5 py-1 text-[11px] font-bold hover:bg-[#B87A3D]/15"
                    >
                      تفاصيل الطلب (06)
                    </Link>
                    <button
                      type="button"
                      data-testid="unpin-order-btn"
                      onClick={() => setPinnedOrderCode(null)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#B87A3D] px-2.5 py-1 text-[11px] font-bold text-white"
                    >
                      <PinOff className="h-3 w-3" />
                      <span>إلغاء التثبيت</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* PRE-PRODUCTION QUEUE STRIP (Honest container for imported commercial-only doors) */}
          {visibleGroups.preproduction.length > 0 && (
            <section
              data-testid="preproduction-queue-strip"
              className={`rounded-2xl border border-dashed border-sky-400 p-3.5 ${
                isDarkSurface ? "bg-sky-950/25" : "bg-sky-50/70"
              }`}
            >
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-black text-sky-900 dark:text-sky-200">
                  <Layers className="h-4 w-4 text-sky-600" />
                  <span>
                    بانتظار بدء الإنتاج ({visibleGroups.preproduction.length} أبواب مستوردة بدون
                    سجل تشغيل سابق)
                  </span>
                </div>
                <span className="text-[11px] text-sky-700 dark:text-sky-300">
                  يمكن إدخالها إلى محطة التلبيس عبر لوحة المحاكاة دون اختلاق تاريخ تصنيع.
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {visibleGroups.preproduction.map((item) => (
                  <DoorProductionCard
                    key={item.door.doorCode}
                    item={item}
                    compactQueue
                    wallboardMode={wallboardMode}
                    darkMode={darkMode}
                    highlightedOrderCode={effectiveHighlightedOrder}
                    pinnedOrderCode={pinnedOrderCode}
                    onHoverOrder={setHoveredOrderCode}
                    onTogglePinOrder={handleTogglePinOrder}
                    onSelectDoor={setSelectedDoorCode}
                    onInspectException={(doorCode, kind) =>
                      setExceptionModalState({ doorCode, kind })
                    }
                    onDragAttemptBlocked={handleDragBlocked}
                  />
                ))}
              </div>
            </section>
          )}

          {/* EMPTY FILTER RESULT STATE */}
          {isFiltered && filteredEnriched.length === 0 ? (
            <div
              data-testid="empty-filter-state"
              className={`rounded-3xl border p-10 text-center ${cardSurface}`}
            >
              <p className="text-sm font-black">
                لا توجد أبواب مطابقة لمعايير التصفية أو البحث الحالية.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-3 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-extrabold text-white"
              >
                إعادة إظهار جميع الأبواب ({allEnriched.length})
              </button>
            </div>
          ) : !wallboardMode && isMobileViewport ? (
            /* MOBILE STATION/QUEUE SELECTOR VIEW (< 768px, 390px viewport — ZERO horizontal overflow & ZERO duplicate DOM nodes!) */
            <div data-testid="mobile-production-board" className="space-y-3">
              <div className="flex gap-1.5 overflow-x-auto pb-1.5">
                {mobileLaneTabs.map((tab) => {
                  const active = mobileLane === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      data-testid={`mobile-lane-tab-${tab.key}`}
                      onClick={() => setMobileLane(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                        active
                          ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                          : tab.accent === "bottleneck"
                            ? "border-rose-400 bg-rose-50 text-rose-900"
                            : inputSurface
                      }`}
                    >
                      <span>{tab.labelAr}</span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                          active ? "bg-white/20 text-white" : "bg-stone-200/80 text-stone-800"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                {mobileLane.startsWith("station:") &&
                  renderStationColumn(
                    mobileLane.replace("station:", "") as ProductionStationCode,
                    true
                  )}
                {mobileLane.startsWith("queue:") &&
                  renderQueueLane(
                    mobileLane.replace("queue:", "") as ProductionStationCode,
                    true
                  )}
                {mobileLane === "quality_queue" && renderQualityGateColumn(true)}
                {mobileLane === "ready" && renderReadyColumn(true)}
              </div>
            </div>
          ) : (
            /* DESKTOP / TABLET / WALLBOARD FLOW BOARD (internal horizontal scroll — zero page overflow!) */
            <div
              ref={boardScrollRef}
              data-testid="production-flow-board"
              className="sindean-surface-scroll w-full max-w-full overflow-x-auto pb-4"
            >
              <div className="inline-flex min-w-max items-stretch gap-2.5">
                {PRODUCTION_STATIONS_ORDER.map((stationCode, idx) => {
                  const nextQueueTarget =
                    idx < INTERSTATION_QUEUE_TARGETS.length
                      ? INTERSTATION_QUEUE_TARGETS[idx]
                      : null;
                  return (
                    <React.Fragment key={stationCode}>
                      {renderStationColumn(stationCode, false)}
                      {nextQueueTarget && (
                        <>
                          <div
                            aria-hidden="true"
                            className="flex shrink-0 items-center text-stone-400"
                          >
                            <ArrowLeft className="h-4 w-4" />
                          </div>
                          {renderQueueLane(nextQueueTarget, false)}
                          <div
                            aria-hidden="true"
                            className="flex shrink-0 items-center text-stone-400"
                          >
                            <ArrowLeft className="h-4 w-4" />
                          </div>
                        </>
                      )}
                    </React.Fragment>
                  );
                })}

                <div
                  aria-hidden="true"
                  className="flex shrink-0 items-center text-teal-600"
                >
                  <ArrowLeft className="h-4 w-4" />
                </div>
                {renderQualityGateColumn(false)}

                <div
                  aria-hidden="true"
                  className="flex shrink-0 items-center text-[#0E6B4E]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </div>
                {renderReadyColumn(false)}
              </div>
            </div>
          )}
        </main>

      {/* Door Journey Drawer */}
      <DoorJourneyDrawer
        item={selectedDoorItem}
        config={workspace.config}
        role={role}
        darkMode={isDarkSurface}
        onClose={() => setSelectedDoorCode(null)}
        onNotify={notify}
      />

      {/* Simulation Drawer */}
      {simDrawerOpen && roleMeta.canUseSimulationTools && (
        <ProductionSimulationDrawer
          doors={allEnriched}
          config={workspace.config}
          autoSimRunning={autoSimRunning}
          busy={busy}
          darkMode={isDarkSurface}
          onToggleAutoSim={() => {
            setAutoSimRunning((prev) => {
              const next = !prev;
              notify(
                next ? "success" : "warn",
                next
                  ? "تم تفعيل المحاكاة التلقائية (حدث انتقال تشغيلي كل 7 ثوانٍ)."
                  : "تم إيقاف المحاكاة التلقائية."
              );
              return next;
            });
          }}
          onAction={(payload) => executeAction(payload, false)}
          onClose={() => setSimDrawerOpen(false)}
        />
      )}

      {/* Auxiliary Modals (Import JSON, Central Config, Queue Inspector, Late/Stale Detail) */}
      <ProductionBoardAuxModals
        config={workspace.config}
        darkMode={isDarkSurface}
        busy={busy}
        importOpen={importOpen}
        configOpen={configOpen}
        queueModal={queueModalData}
        exceptionModal={exceptionModalData}
        onCloseAll={() => {
          setImportOpen(false);
          setConfigOpen(false);
          setQueueModalTarget(null);
          setExceptionModalState(null);
        }}
        onAction={(payload) => executeAction(payload, false)}
        onSelectDoor={setSelectedDoorCode}
      />

      {/* Hover Order Highlight Floating Pill (ZERO layout shift while hovering cards!) */}
      {!wallboardMode &&
        highlightedOrderSummary &&
        !highlightedOrderSummary.isPinned && (
          <div
            data-testid="order-hover-highlight-pill"
            className="pointer-events-none fixed bottom-5 right-5 z-40 hidden items-center gap-2 rounded-2xl border border-[#D19A5E] bg-[#171412]/95 px-4 py-2.5 text-xs font-extrabold text-stone-100 shadow-2xl backdrop-blur-md md:flex"
          >
            <Sparkles className="h-4 w-4 text-[#E5B176]" />
            <span>
              هذا الطلب{" "}
              <strong dir="ltr" className="font-mono text-[#E5B176]">
                {highlightedOrderSummary.orderCode}
              </strong>
              : {highlightedOrderSummary.total} باباً —{" "}
              <span className="text-emerald-400">
                {highlightedOrderSummary.ready} جاهزة
              </span>{" "}
              — {highlightedOrderSummary.followUp} قيد المتابعة
            </span>
          </div>
        )}

      {/* Bottom-Anchored Non-Occluding Toast */}
      {toast && (
        <div
          role="status"
          data-testid="production-board-toast"
          className={`fixed bottom-5 left-5 z-50 flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-extrabold shadow-2xl ${
            toast.kind === "error"
              ? "border-rose-500 bg-rose-950 text-rose-100"
              : toast.kind === "warn"
                ? "border-amber-500 bg-amber-950 text-amber-100"
                : "border-emerald-500 bg-[#0E6B4E] text-white"
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="إغلاق الإشعار"
            className="rounded-md p-0.5 hover:bg-white/15"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </SindeanAppShell>
  );
}
