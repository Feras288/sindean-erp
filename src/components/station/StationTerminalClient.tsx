"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  ArrowLeft,
  BellRing,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FlaskConical,
  HelpCircle,
  Keyboard,
  Layers,
  Lock,
  Moon,
  PauseCircle,
  Play,
  QrCode,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Sun,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from "lucide-react";
import { SindeanNavDrawerTrigger } from "@/components/shell/SindeanNavDrawerTrigger";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  COLOR_SWATCH_META,
  MODEL_LABEL_AR,
} from "@/domain/production-board/config";
import {
  formatRiyadhClock,
  formatShortMinutesAr,
} from "@/domain/production-board/engine";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import type {
  ProductionBoardDoorDto,
  ProductionStationCode,
} from "@/domain/production-board/types";
import {
  STATION_STOP_REASON_MAP,
  STATION_STOP_REASONS,
  STATION_TERMINAL_ROLES,
  STATION_TIMING_CONFIG,
} from "@/domain/station/config";
import {
  buildStationExportPayload,
  computeStationOperationTimer,
  evaluateDoorEligibilityForStation,
  stopRequiresManagerApproval,
} from "@/domain/station/engine";
import type {
  ScanEligibilityResult,
  StationScanInputMethod,
  StationStopReasonCode,
  StationTerminalRoleKey,
  StationWorkspaceResponse,
  StationWorkstationState,
} from "@/domain/station/types";
import { CameraQrModal } from "./CameraQrModal";
import { StationDoorDiagram } from "./StationDoorDiagram";
import { StationToolsDrawer } from "./StationToolsDrawer";

interface StationTerminalClientProps {
  initialWorkspace: StationWorkspaceResponse;
  initialDoorId?: string | null;
  initialOrderId?: string | null;
  initialDemoOpen?: boolean;
}

interface RejectionViewState {
  headlineAr: string;
  locationLabelAr?: string | null;
  detailAr: string;
  scannedCode: string;
  conflictActiveDoorCode?: string | null;
}

interface SuccessViewState {
  doorCode: string;
  stationNameAr: string;
  nextDestinationAr: string;
  actualMinutes: number;
  referenceMinutes: number;
  wasRework: boolean;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

function safeReadStorage(key: string): string | null {
  try {
    return typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Graceful fallback if storage unavailable
  }
}

export function StationTerminalClient({
  initialWorkspace,
  initialDoorId = null,
  initialOrderId = null,
  initialDemoOpen = false,
}: StationTerminalClientProps) {
  void initialOrderId;
  const [workspace, setWorkspace] =
    useState<StationWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<StationTerminalRoleKey>(initialWorkspace.role);
  const [busy, setBusy] = useState(false);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);

  // Deterministic initial clock matching SSR payload (ZERO hydration mismatch!)
  const [nowMs, setNowMs] = useState<number>(() => {
    const parsed = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(parsed) ? parsed : 1795400000000;
  });

  // Connectivity simulation (Section 24 — independent from navigator.onLine!)
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const isOffline = simulatedOffline || serverUnreachable;

  // Core Workstation State Machine (Section 28)
  const [wsState, setWsState] = useState<StationWorkstationState>("WAITING_SCAN");
  const [selectedDoorCode, setSelectedDoorCode] = useState<string | null>(null);
  const [activeTerminalDoorCode, setActiveTerminalDoorCode] = useState<
    string | null
  >(null);
  const [rejectionState, setRejectionState] =
    useState<RejectionViewState | null>(null);
  const [successState, setSuccessState] = useState<SuccessViewState | null>(null);

  // Sub-modes & Drawers
  const [manualOpen, setManualOpen] = useState(false);
  const [manualInput, setManualInput] = useState("");
  const [manualErrorAr, setManualErrorAr] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraForceUnsupported, setCameraForceUnsupported] = useState(false);
  const [problemOpen, setProblemOpen] = useState(false);
  const [problemReason, setProblemReason] =
    useState<StationStopReasonCode>("MACHINE_FAULT");
  const [problemNote, setProblemNote] = useState("");
  const [problemErrorAr, setProblemErrorAr] = useState<string | null>(null);
  const [resumeNote, setResumeNote] = useState("");
  const [resumeErrorAr, setResumeErrorAr] = useState<string | null>(null);

  // Incoming queue panel (collapsible) + show-more toggle (5 by default per Section 22!)
  const [queueOpen, setQueueOpen] = useState(true);
  const [showAllIncoming, setShowAllIncoming] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(initialDemoOpen);

  // Keyboard Wedge scanner input & debounce refs (Section 7)
  const [wedgeValue, setWedgeValue] = useState("");
  const wedgeInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const inFlightRef = useRef(false);
  const autoReturnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initialDoorHandledRef = useRef(false);

  // Fixed bottom-corner toast (zero layout shift)
  const [toast, setToast] = useState<ToastItem | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback(
    (kind: "success" | "warn" | "error", text: string) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ id: Date.now(), kind, text });
      toastTimerRef.current = setTimeout(() => setToast(null), 4200);
    },
    []
  );

  const clearAutoReturn = useCallback(() => {
    if (autoReturnTimerRef.current) {
      clearTimeout(autoReturnTimerRef.current);
      autoReturnTimerRef.current = null;
    }
  }, []);

  // Load persisted queue collapse preference safely
  useEffect(() => {
    const saved = safeReadStorage("sindean_station_queue_open");
    if (saved === "0") setQueueOpen(false);
  }, []);

  const toggleQueuePanel = useCallback(() => {
    setQueueOpen((prev) => {
      const next = !prev;
      safeWriteStorage("sindean_station_queue_open", next ? "1" : "0");
      return next;
    });
  }, []);

  // 1-second timestamp-driven live clock + visibilitychange resync (Section 16!)
  useEffect(() => {
    const syncClock = () => setNowMs(Date.now());
    syncClock();
    const interval = setInterval(syncClock, 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      clearAutoReturn();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [clearAutoReturn]);

  // Restore scanner focus safely ONLY when waiting for scan & no input/drawer/modal is open (Section 7!)
  const focusWedgeSafely = useCallback(() => {
    if (
      isOffline ||
      wsState !== "WAITING_SCAN" ||
      manualOpen ||
      cameraOpen ||
      problemOpen ||
      toolsOpen ||
      helpOpen ||
      workspace.restrictedExternalRole
    ) {
      return;
    }
    const active = document.activeElement;
    if (
      active &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT") &&
      active !== wedgeInputRef.current
    ) {
      return;
    }
    wedgeInputRef.current?.focus({ preventScroll: true });
  }, [
    isOffline,
    wsState,
    manualOpen,
    cameraOpen,
    problemOpen,
    toolsOpen,
    helpOpen,
    workspace.restrictedExternalRole,
  ]);

  useEffect(() => {
    const id = setTimeout(focusWedgeSafely, 60);
    return () => clearTimeout(id);
  }, [focusWedgeSafely]);

  // Lookup selected door from single source of truth `workspace.allDoors`
  const selectedDoor: ProductionBoardDoorDto | null = useMemo(() => {
    if (!selectedDoorCode) return null;
    return (
      workspace.allDoors.find((d) => d.doorCode === selectedDoorCode) ?? null
    );
  }, [workspace.allDoors, selectedDoorCode]);

  const activeTerminalDoor: ProductionBoardDoorDto | null = useMemo(() => {
    if (activeTerminalDoorCode) {
      const found = workspace.allDoors.find(
        (d) =>
          d.doorCode === activeTerminalDoorCode &&
          d.locationKind === "station" &&
          d.locationStation === workspace.station.stationCode
      );
      if (found) return found;
    }
    return null;
  }, [workspace.allDoors, workspace.station.stationCode, activeTerminalDoorCode]);

  // Helper: transition cleanly back to WAITING_SCAN
  const returnToWaitingScan = useCallback(() => {
    clearAutoReturn();
    setWsState("WAITING_SCAN");
    setSelectedDoorCode(null);
    setRejectionState(null);
    setSuccessState(null);
    setProblemOpen(false);
    setManualOpen(false);
    setManualErrorAr(null);
    setWedgeValue("");
  }, [clearAutoReturn]);

  // Unified Scan & Eligibility Verification Handler (Keyboard Wedge + Camera + Manual + Queue + Demo!)
  const handleUnifiedScan = useCallback(
    async (rawInput: string, inputMethod: StationScanInputMethod) => {
      if (isOffline) {
        notify("error", "انقطع الاتصال — لا يمكن تنفيذ المسح حالياً.");
        return;
      }

      const trimmed = rawInput.trim();
      if (!trimmed) {
        if (inputMethod === "manual") {
          setManualErrorAr("يرجى إدخال رقم الباب قبل التحقق (مثال: DR-000521).");
        }
        return;
      }

      // Deduplicate rapid double-Enter from hardware wedge scanner (Section 7)
      const now = Date.now();
      if (
        inputMethod === "keyboard_wedge" &&
        lastScanRef.current.code === trimmed.toUpperCase() &&
        now - lastScanRef.current.at < STATION_TIMING_CONFIG.scannerDebounceMs
      ) {
        return;
      }
      lastScanRef.current = { code: trimmed.toUpperCase(), at: now };

      if (inFlightRef.current) return;
      inFlightRef.current = true;
      clearAutoReturn();
      setManualErrorAr(null);
      setBusy(true);

      // Immediate local pre-check for zero perceived latency, backed by real server audit/state verification!
      const localCheck = evaluateDoorEligibilityForStation({
        rawInput: trimmed,
        stationCode: workspace.station.stationCode,
        allDoors: workspace.allDoors,
        activeTerminalDoorCode,
        maxConcurrentOperations: workspace.station.maxConcurrentOperations,
        boardConfig: workspace.boardConfig,
      });

      const applyScanOutcome = (result: ScanEligibilityResult) => {
        setManualOpen(false);
        setManualInput("");
        setWedgeValue("");
        setProblemOpen(false);

        if (result.outcome === "ELIGIBLE_NEW") {
          setSelectedDoorCode(result.door.doorCode);
          setRejectionState(null);
          setSuccessState(null);
          setWsState(result.isRework ? "REWORK_READY" : "DOOR_READY");
          return;
        }

        if (result.outcome === "ELIGIBLE_RESUME_ACTIVE") {
          setSelectedDoorCode(result.door.doorCode);
          setActiveTerminalDoorCode(result.door.doorCode);
          setRejectionState(null);
          setSuccessState(null);
          setWsState(result.isStopped ? "STOPPED" : "ACTIVE_WORK");
          const defaultPreset =
            result.door.activeStop
              ? STATION_STOP_REASON_MAP[result.door.activeStop.reasonCode]
                  ?.resolutionPresetsAr[0] ?? "تمت معالجة السبب واستئناف العمل"
              : "";
          setResumeNote(defaultPreset);
          return;
        }

        // Rejected states -> Huge Red Overlay + Auto-Return (Section 12!)
        if (result.outcome === "REJECTED_WRONG_STATION") {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: `مكانه الآن: ${result.locationLabelAr}`,
            detailAr: result.detailAr,
            scannedCode: result.door.doorCode,
          });
        } else if (result.outcome === "REJECTED_REWORK_OTHER_STATION") {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: `المحطة الصحيحة لإعادة العمل: ${result.correctStationLabelAr}`,
            detailAr: result.detailAr,
            scannedCode: result.door.doorCode,
          });
        } else if (
          result.outcome === "REJECTED_READY" ||
          result.outcome === "REJECTED_DELIVERED"
        ) {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr:
              result.outcome === "REJECTED_READY"
                ? "مكانه الآن: جاهز للتسليم"
                : "مكانه الآن: مُسلّم للعميل",
            detailAr: result.detailAr,
            scannedCode: result.door.doorCode,
          });
        } else if (result.outcome === "REJECTED_ACTIVE_CONFLICT") {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: `الباب النشط حالياً: ${result.activeDoor.doorCode}`,
            detailAr: result.detailAr,
            scannedCode: result.scannedDoor.doorCode,
            conflictActiveDoorCode: result.activeDoor.doorCode,
          });
        } else if (result.outcome === "REJECTED_ORDER_QR") {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: "ملصق طلب وليس ملصق باب",
            detailAr: result.detailAr,
            scannedCode: result.orderCode,
          });
        } else if (result.outcome === "REJECTED_UNKNOWN") {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: null,
            detailAr: result.detailAr,
            scannedCode: result.doorCode,
          });
        } else {
          setRejectionState({
            headlineAr: result.headlineAr,
            locationLabelAr: null,
            detailAr: result.detailAr,
            scannedCode: result.rawPayload || "—",
          });
        }

        setWsState("REJECTED");
        // Optional subtle haptic feedback when supported (never relied upon)
        try {
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate?.([120, 60, 120]);
          }
        } catch {
          // Ignore vibration unsupported
        }

        autoReturnTimerRef.current = setTimeout(() => {
          setWsState((curr) => (curr === "REJECTED" ? "WAITING_SCAN" : curr));
          setRejectionState(null);
        }, STATION_TIMING_CONFIG.rejectionAutoReturnMs);
      };

      try {
        const res = await fetch("/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "SCAN_VERIFY",
            stationCode: workspace.station.stationCode,
            role,
            rawInput: trimmed,
            inputMethod,
            activeTerminalDoorCode,
          }),
        });

        const data = (await res.json()) as {
          workspace?: StationWorkspaceResponse;
          scanResult?: ScanEligibilityResult;
          error?: string;
        };

        if (!res.ok) {
          notify("error", data.error ?? "تعذر التحقق من الرمز حالياً.");
          return;
        }

        setServerUnreachable(false);
        if (data.workspace) setWorkspace(data.workspace);
        applyScanOutcome(data.scanResult ?? localCheck);
      } catch {
        setServerUnreachable(true);
        notify("error", "تعذر الاتصال بخادم المحطة.");
      } finally {
        inFlightRef.current = false;
        setBusy(false);
      }
    },
    [
      isOffline,
      notify,
      clearAutoReturn,
      workspace.station.stationCode,
      workspace.station.maxConcurrentOperations,
      workspace.allDoors,
      workspace.boardConfig,
      activeTerminalDoorCode,
      role,
    ]
  );

  // Handle optional `?doorId=` deep link from Screen 10 cleanly once on mount!
  useEffect(() => {
    if (
      initialDoorId &&
      !initialDoorHandledRef.current &&
      !workspace.restrictedExternalRole
    ) {
      initialDoorHandledRef.current = true;
      void handleUnifiedScan(initialDoorId, "demo");
    }
  }, [initialDoorId, workspace.restrictedExternalRole, handleUnifiedScan]);

  // Start Operation («ابدأ») — Idempotent & Double-Tap Protected (Section 14)
  const handleStartOperation = useCallback(async () => {
    if (isOffline || !selectedDoor || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "START_OPERATION",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: selectedDoor.doorCode,
          activeTerminalDoorCode,
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        door?: ProductionBoardDoorDto;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر بدء العملية للباب.");
        return;
      }
      setServerUnreachable(false);
      if (data.workspace) setWorkspace(data.workspace);
      setActiveTerminalDoorCode(selectedDoor.doorCode);
      setSelectedDoorCode(selectedDoor.doorCode);
      setWsState("ACTIVE_WORK");
      setProblemOpen(false);
      if (data.messageAr) notify("success", data.messageAr);
    } catch {
      setServerUnreachable(true);
      notify("error", "انقطع الاتصال أثناء تسجيل بدء العملية.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [
    isOffline,
    selectedDoor,
    workspace.station.stationCode,
    role,
    activeTerminalDoorCode,
    notify,
  ]);

  // Complete Operation («تم») — Idempotent & Protected against Stopped Doors (Sections 17 & 18)
  const handleCompleteOperation = useCallback(async () => {
    if (isOffline || !selectedDoor || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE_OPERATION",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: selectedDoor.doorCode,
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        completionSummary?: SuccessViewState;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر إكمال العملية للباب.");
        return;
      }
      setServerUnreachable(false);
      if (data.workspace) setWorkspace(data.workspace);
      if (activeTerminalDoorCode === selectedDoor.doorCode) {
        setActiveTerminalDoorCode(null);
      }
      setProblemOpen(false);
      setSuccessState(
        data.completionSummary ?? {
          doorCode: selectedDoor.doorCode,
          stationNameAr: workspace.station.stationNameAr,
          nextDestinationAr: "بانتظار الخط الآلي",
          actualMinutes: 1,
          referenceMinutes: workspace.station.defaultReferenceMinutes,
          wasRework: selectedDoor.isRework,
        }
      );
      setWsState("SUCCESS");

      clearAutoReturn();
      autoReturnTimerRef.current = setTimeout(() => {
        setWsState((curr) => (curr === "SUCCESS" ? "WAITING_SCAN" : curr));
        setSelectedDoorCode(null);
        setSuccessState(null);
      }, STATION_TIMING_CONFIG.successAutoReturnMs);
    } catch {
      setServerUnreachable(true);
      notify("error", "انقطع الاتصال أثناء تسجيل إكمال العملية.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [
    isOffline,
    selectedDoor,
    workspace.station.stationCode,
    workspace.station.stationNameAr,
    workspace.station.defaultReferenceMinutes,
    role,
    activeTerminalDoorCode,
    notify,
    clearAutoReturn,
  ]);

  // Report Problem & Record Stop (Section 19)
  const handleReportProblem = useCallback(async () => {
    if (isOffline || !selectedDoor || inFlightRef.current) return;
    const reasonMeta = STATION_STOP_REASON_MAP[problemReason];
    if (reasonMeta?.requiresNote && problemNote.trim().length < 3) {
      setProblemErrorAr(
        "يرجى كتابة ملاحظة مختصرة عند اختيار «سبب آخر»."
      );
      return;
    }

    inFlightRef.current = true;
    setProblemErrorAr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "REPORT_PROBLEM",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: selectedDoor.doorCode,
          reasonCode: problemReason,
          noteAr: problemNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        setProblemErrorAr(data.error ?? "تعذر تسجيل التوقف.");
        return;
      }
      setServerUnreachable(false);
      if (data.workspace) setWorkspace(data.workspace);
      setProblemOpen(false);
      setProblemNote("");
      setResumeNote(
        reasonMeta?.resolutionPresetsAr[0] ?? "تمت معالجة العطل واستئناف العمل"
      );
      setWsState("STOPPED");
      if (data.messageAr) notify("warn", data.messageAr);
    } catch {
      setServerUnreachable(true);
      notify("error", "انقطع الاتصال أثناء تسجيل المشكلة.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [
    isOffline,
    selectedDoor,
    problemReason,
    problemNote,
    workspace.station.stationCode,
    role,
    notify,
  ]);

  // Resume Stopped Operation (Section 20)
  const handleResumeOperation = useCallback(async () => {
    if (isOffline || !selectedDoor || inFlightRef.current) return;
    if (resumeNote.trim().length < 3) {
      setResumeErrorAr("يرجى اختيار أو كتابة إجراء المعالجة قبل استئناف العمل.");
      return;
    }
    inFlightRef.current = true;
    setResumeErrorAr(null);
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESUME_OPERATION",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: selectedDoor.doorCode,
          resolutionNoteAr: resumeNote.trim(),
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        setResumeErrorAr(data.error ?? "تعذر استئناف العمل.");
        return;
      }
      setServerUnreachable(false);
      if (data.workspace) setWorkspace(data.workspace);
      setActiveTerminalDoorCode(selectedDoor.doorCode);
      setWsState("ACTIVE_WORK");
      if (data.messageAr) notify("success", data.messageAr);
    } catch {
      setServerUnreachable(true);
      notify("error", "انقطع الاتصال أثناء الاستئناف.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [
    isOffline,
    selectedDoor,
    resumeNote,
    workspace.station.stationCode,
    role,
    notify,
  ]);

  // Escalate Admin-Gated Stop (Section 20)
  const handleEscalateStop = useCallback(async () => {
    if (isOffline || !selectedDoor || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ESCALATE_STOP",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: selectedDoor.doorCode,
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر إرسال التنبيه للمشرف.");
        return;
      }
      if (data.workspace) setWorkspace(data.workspace);
      if (data.messageAr) notify("warn", data.messageAr);
    } catch {
      setServerUnreachable(true);
      notify("error", "انقطع الاتصال أثناء إحالة التوقف.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [isOffline, selectedDoor, workspace.station.stationCode, role, notify]);

  // Switch station / role cleanly
  const fetchStationWorkspace = useCallback(
    async (
      nextStation: ProductionStationCode,
      nextRole: StationTerminalRoleKey
    ) => {
      setBusy(true);
      try {
        const res = await fetch(
          `/api/station?station=${encodeURIComponent(nextStation)}&role=${encodeURIComponent(nextRole)}`,
          { cache: "no-store" }
        );
        const data = (await res.json()) as StationWorkspaceResponse & {
          error?: string;
        };
        if (!res.ok) {
          notify("error", data.error ?? "تعذر تحديث المحطة.");
          return;
        }
        setServerUnreachable(false);
        setWorkspace(data);
        setRole(nextRole);
        if (nextStation !== workspace.station.stationCode) {
          setActiveTerminalDoorCode(null);
          returnToWaitingScan();
        }
        notify(
          "success",
          `تم التحديث إلى ${data.station.stationFullTitleAr} (${STATION_TERMINAL_ROLES[nextRole].titleAr}).`
        );
      } catch {
        setServerUnreachable(true);
        notify("error", "تعذر الاتصال بالخادم.");
      } finally {
        setBusy(false);
      }
    },
    [notify, returnToWaitingScan, workspace.station.stationCode]
  );

  // Trigger Demo Scenario 15 (Overrun > 100%)
  const handleTriggerOverrun = useCallback(async () => {
    if (isOffline || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DEMO_TRIGGER_OVERRUN",
          stationCode: workspace.station.stationCode,
          role,
          doorCode: activeTerminalDoorCode ?? selectedDoorCode ?? undefined,
          overrunExtraMinutes: 3,
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        door?: ProductionBoardDoorDto;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر تشغيل تجربة تجاوز المدة.");
        return;
      }
      if (data.workspace) setWorkspace(data.workspace);
      if (data.door) {
        setSelectedDoorCode(data.door.doorCode);
        setActiveTerminalDoorCode(data.door.doorCode);
        setWsState("ACTIVE_WORK");
        setProblemOpen(false);
      }
      if (data.messageAr) notify("warn", data.messageAr);
    } catch {
      setServerUnreachable(true);
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }, [
    isOffline,
    workspace.station.stationCode,
    role,
    activeTerminalDoorCode,
    selectedDoorCode,
    notify,
  ]);

  // JSON Export (Section 31)
  const handleExportJson = useCallback(() => {
    const payload = buildStationExportPayload({
      stationCode: workspace.station.stationCode,
      operatorId: workspace.station.operatorId,
      operatorName: workspace.station.operatorName,
      doors: workspace.allDoors,
      events: workspace.recentEvents,
      exportedAt: new Date().toISOString(),
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-station-${workspace.station.stationCode.toLowerCase()}-events.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(
      "success",
      `تم تصدير سجل ${workspace.station.stationFullTitleAr} بصيغة JSON بنجاح.`
    );
  }, [workspace, notify]);

  // JSON Import (Section 31)
  const handleImportJson = useCallback(
    async (rawJson: string) => {
      setBusy(true);
      try {
        const res = await fetch("/api/station/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "IMPORT_JSON",
            stationCode: workspace.station.stationCode,
            role,
            rawJson,
          }),
        });
        const data = (await res.json()) as {
          workspace?: StationWorkspaceResponse;
          messageAr?: string;
          error?: string;
        };
        if (!res.ok) {
          notify("error", data.error ?? "ملف JSON غير صالح.");
          return;
        }
        if (data.workspace) setWorkspace(data.workspace);
        if (data.messageAr) notify("success", data.messageAr);
      } catch {
        notify("error", "تعذر استيراد ملف JSON.");
      } finally {
        setBusy(false);
      }
    },
    [workspace.station.stationCode, role, notify]
  );

  // Reset Demo Data
  const handleResetDemo = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/station/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESET_DEMO_DATA",
          stationCode: workspace.station.stationCode,
          role,
        }),
      });
      const data = (await res.json()) as {
        workspace?: StationWorkspaceResponse;
        messageAr?: string;
        error?: string;
      };
      if (!res.ok) {
        notify("error", data.error ?? "تعذر إعادة الضبط.");
        return;
      }
      if (data.workspace) setWorkspace(data.workspace);
      setActiveTerminalDoorCode(null);
      setSimulatedOffline(false);
      setServerUnreachable(false);
      returnToWaitingScan();
      if (data.messageAr) notify("success", data.messageAr);
    } catch {
      notify("error", "تعذر الاتصال لإعادة الضبط.");
    } finally {
      setBusy(false);
    }
  }, [workspace.station.stationCode, role, returnToWaitingScan, notify]);

  // Derived Riyadh clock & timers
  const riyadhClock = useMemo(() => formatRiyadhClock(nowMs), [nowMs]);
  const activeTimer = useMemo(() => {
    if (!selectedDoor?.currentOperation) return null;
    return computeStationOperationTimer({
      operation: selectedDoor.currentOperation,
      isStopped: selectedDoor.isStopped,
      activeStop: selectedDoor.activeStop,
      nowMs,
    });
  }, [selectedDoor, nowMs]);

  const roleMeta = STATION_TERMINAL_ROLES[role];
  const visibleIncomingDoors = showAllIncoming
    ? workspace.incomingQueue
    : workspace.incomingQueue.slice(
        0,
        STATION_TIMING_CONFIG.defaultIncomingVisibleCount
      );
  const hiddenIncomingCount = Math.max(
    0,
    workspace.incomingQueue.length - visibleIncomingDoors.length
  );

  // Restricted External Role View (RBAC Server Enforcement)
  if (workspace.restrictedExternalRole) {
    return (
      <div
        dir="rtl"
        data-testid="station-restricted-view"
        className="flex min-h-screen flex-col items-center justify-center bg-[#FAF8F5] p-6 text-center text-[#171412]"
      >
        <div className="w-full max-w-lg space-y-5 rounded-3xl border-2 border-[#E3D9CB] bg-white p-8 shadow-xl">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
            <Lock className="h-9 w-9" />
          </div>
          <h1 className="text-2xl font-black">شاشة محطة التشغيل مخصصة لفريق المصنع</h1>
          <p className="text-base font-medium leading-relaxed text-[#5C534B]">
            {roleMeta.scopeNoticeAr}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href="/track"
              className="flex min-h-[56px] items-center gap-2 rounded-2xl bg-[#0E6B4E] px-6 text-base font-black text-white"
            >
              <span>الانتقال إلى تتبع الطلبات</span>
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <button
              type="button"
              onClick={() =>
                void fetchStationWorkspace(
                  workspace.station.stationCode,
                  "station_worker"
                )
              }
              data-testid="station-switch-back-worker-btn"
              className="flex min-h-[56px] items-center gap-2 rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-5 text-sm font-black"
            >
              <span>العودة لوضع عامل المحطة</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      data-testid="station-terminal-root"
      data-theme={darkMode ? "dark" : "light"}
      data-ws-state={isOffline ? "OFFLINE" : wsState}
      className={`${darkMode ? "dark" : ""} flex min-h-screen flex-col bg-[#FAF8F5] text-[#171412] transition-colors dark:bg-[#12100E] dark:text-stone-100`}
    >
      {/* =====================================================================
          1. COMPACT INDUSTRIAL STATION HEADER (Glove-friendly 48px + Unified Nav Drawer)
         ===================================================================== */}
      <header className="sticky top-0 z-30 border-b-2 border-[#E3D9CB] bg-[#171412] px-3 py-2.5 text-white shadow-md sm:px-5 dark:border-[#2F2924]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5">
          {/* Unified App Switcher + Station Title & Operator */}
          <div className="flex items-center gap-2.5 sm:gap-3">
            <SindeanNavDrawerTrigger
              activeNavId="station"
              variant="dark-header"
              size="tall"
              darkMode={darkMode}
              onToggleDarkMode={toggleDarkMode}
              quickReturnLink={{
                href: "/production-board",
                labelAr: "العودة إلى لوحة قيادة الإنتاج",
              }}
            />
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0E6B4E] text-white shadow-inner">
              <Wrench className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  data-testid="station-header-title"
                  className="font-display text-xl font-black tracking-tight sm:text-2xl"
                >
                  {workspace.station.stationFullTitleAr}
                </h1>
                <span className="rounded-lg bg-[#B87A3D]/25 px-2 py-0.5 font-mono text-xs font-bold text-[#E5B176]">
                  SINDEAN · 0{workspace.station.stationOrder}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-300">
                <span
                  data-testid="station-operator-name"
                  className="font-extrabold text-white"
                >
                  {workspace.station.operatorName}
                </span>
                <span className="opacity-50">•</span>
                <span>{workspace.station.operatorTitleAr}</span>
              </div>
            </div>
          </div>

          {/* Riyadh Clock + Connectivity Indicator */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {/* Live Riyadh Clock */}
            <div
              data-testid="station-riyadh-clock"
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-left"
            >
              <div
                dir="ltr"
                className="font-mono text-sm font-black tracking-wide text-white sm:text-base"
              >
                {riyadhClock.timeAr}
              </div>
              <div className="text-[10px] font-semibold text-stone-300">
                توقيت الرياض · {riyadhClock.dateAr}
              </div>
            </div>

            {/* System Readiness Indicator (Green / Red + Text + Icon — never color alone!) */}
            <div
              data-testid="station-connectivity-pill"
              className={`flex min-h-[48px] items-center gap-2 rounded-xl border-2 px-3 py-1.5 text-xs font-black sm:text-sm ${
                isOffline
                  ? "border-rose-400 bg-rose-950 text-rose-100"
                  : "border-emerald-400/60 bg-emerald-950/80 text-emerald-100"
              }`}
            >
              {isOffline ? (
                <WifiOff className="h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <Wifi className="h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>
                {isOffline ? "الاتصال بالنظام غير متاح" : "جاهز للعمل"}
              </span>
            </div>

            {/* Compact Secondary Actions (Glove-friendly 48px height) */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleQueuePanel}
                data-testid="toggle-queue-panel-btn"
                className={`flex min-h-[48px] items-center gap-1.5 rounded-xl border px-3 text-xs font-extrabold transition ${
                  queueOpen
                    ? "border-[#D19A5E] bg-[#B87A3D]/25 text-[#F6DFC2]"
                    : "border-white/20 bg-white/10 text-white hover:bg-white/15"
                }`}
              >
                <Layers className="h-4 w-4" />
                <span className="hidden sm:inline">القادمة</span>
                <span
                  data-testid="header-queue-count"
                  className="rounded-lg bg-white/20 px-1.5 py-0.5 font-mono text-xs font-black"
                >
                  {workspace.incomingQueue.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                data-testid="open-help-btn"
                aria-label="مساعدة مختصرة"
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-2.5 text-xs font-extrabold text-white hover:bg-white/15"
              >
                <HelpCircle className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => setToolsOpen(true)}
                data-testid="open-tools-drawer-btn"
                className="flex min-h-[48px] items-center gap-1.5 rounded-xl border border-[#D19A5E]/50 bg-[#D19A5E]/15 px-3 text-xs font-extrabold text-[#F6DFC2] hover:bg-[#D19A5E]/25 cursor-pointer"
              >
                <FlaskConical className="h-4 w-4" />
                <span className="hidden md:inline">أدوات العرض</span>
              </button>

              <button
                type="button"
                onClick={toggleDarkMode}
                aria-label={
                  darkMode ? "التبديل إلى الوضع النهاري الفاتح" : "التبديل إلى الوضع الليلي الداكن"
                }
                title={darkMode ? "الوضع النهاري" : "الوضع الليلي للوردية المسائية"}
                className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-white/20 bg-white/10 px-2.5 text-white hover:bg-white/15 cursor-pointer"
              >
                {darkMode ? (
                  <Sun className="h-5 w-5 text-[#D19A5E]" />
                ) : (
                  <Moon className="h-5 w-5 text-stone-200" />
                )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* =====================================================================
          2. MAIN WORKSPACE + COLLAPSIBLE INCOMING QUEUE (1024×768 Landscape!)
         ===================================================================== */}
      <main className="sindean-station-surface mx-auto flex w-full max-w-[1440px] flex-1 flex-col gap-3 p-3 sm:p-4 lg:flex-row">
        {/* PRIMARY WORK AREA */}
        <section
          className="relative flex flex-1 flex-col rounded-2xl border-2 border-[#E3D9CB] bg-white p-4 shadow-sm sm:p-6 dark:border-[#2F2924] dark:bg-[#1B1815]"
          aria-live="polite"
        >
          {/* OFFLINE BLOCKING OVERLAY (Section 24 — Preserves active operation underneath!) */}
          {isOffline && (
            <div
              data-testid="station-offline-overlay"
              className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-3xl bg-rose-950/95 p-6 text-center text-white"
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-rose-600/30 ring-4 ring-rose-400">
                <WifiOff className="h-14 w-14 text-rose-200" />
              </div>
              <h2 className="mt-5 text-3xl font-black sm:text-4xl">
                انقطع الاتصال — لا تمسح الآن
              </h2>
              <p className="mt-3 max-w-lg text-base font-bold text-rose-100 sm:text-lg">
                توقفت عمليات المسح والتسجيل مؤقتاً. جميع بياناتك والعملية النشطة
                محفوظة ولن تُفقد.
              </p>
              <p className="mt-2 rounded-xl bg-white/10 px-4 py-1.5 text-xs font-bold text-rose-200">
                {simulatedOffline
                  ? "وضع اختبار: محاكاة انقطاع الاتصال مفعّلة من أدوات العرض"
                  : "تعذر الوصول إلى خادم سنديان حالياً"}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {simulatedOffline ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSimulatedOffline(false);
                      notify(
                        "success",
                        "تمت استعادة الاتصال التجريبي واستكمال الحالة السابقة دون فقدان."
                      );
                    }}
                    data-testid="offline-restore-btn"
                    className="flex min-h-[64px] items-center gap-2 rounded-2xl bg-[#0E6B4E] px-8 text-lg font-black text-white shadow-xl active:scale-[0.99]"
                  >
                    <Wifi className="h-6 w-6" />
                    <span>استعادة الاتصال التجريبي</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void fetchStationWorkspace(
                        workspace.station.stationCode,
                        role
                      )
                    }
                    className="flex min-h-[64px] items-center gap-2 rounded-2xl bg-white px-8 text-lg font-black text-rose-950"
                  >
                    <RefreshCw className="h-6 w-6" />
                    <span>إعادة محاولة الاتصال</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* -----------------------------------------------------------------
              STATE 1: WAITING FOR SCAN (Default Idle View — Sections 6, 7, 9, 10)
             ----------------------------------------------------------------- */}
          {wsState === "WAITING_SCAN" && (
            <div
              data-testid="state-waiting-scan"
              className="flex flex-1 flex-col justify-between gap-4"
            >
              {/* Banner to jump back if there is an active/stopped operation in this station */}
              {(activeTerminalDoor || workspace.stationDoors.length > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#B87A3D]/50 bg-[#FAF4EC] px-4 py-2.5">
                  <div className="flex items-center gap-2 text-sm font-black text-[#7B4C1F]">
                    <Clock className="h-5 w-5 shrink-0 text-[#B87A3D]" />
                    <span>
                      يوجد {workspace.stationDoors.length} باب داخل{" "}
                      {workspace.station.stationFullTitleAr} حالياً:
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {workspace.stationDoors.map((d) => (
                      <button
                        key={d.doorCode}
                        type="button"
                        data-testid={`resume-station-door-${d.doorCode}`}
                        onClick={() =>
                          void handleUnifiedScan(d.doorCode, "queue_select")
                        }
                        className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-black text-white ${
                          d.isStopped
                            ? "bg-amber-700 hover:bg-amber-800"
                            : "bg-[#0E6B4E] hover:bg-[#0a553d]"
                        }`}
                      >
                        <span dir="ltr" className="font-mono">
                          {d.doorCode}
                        </span>
                        <span>({d.isStopped ? "متوقف" : "جارٍ الآن"})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Huge Central Scan Zone */}
              {!manualOpen ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border-3 border-dashed border-[#0E6B4E]/45 bg-[#FAF8F5] px-4 py-6 text-center">
                  <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-[#0E6B4E] text-white shadow-lg">
                    <ScanLine className="h-14 w-14" />
                  </div>
                  <h2 className="mt-4 text-3xl font-black text-[#171412] sm:text-4xl">
                    امسح رمز الباب
                  </h2>
                  <p className="mt-2 max-w-md text-base font-bold text-[#5C534B]">
                    وجّه الماسح نحو ملصق الباب، أو استخدم الإدخال اليدوي.
                  </p>

                  {/* Live Keyboard-Wedge Scanner Input Box (Section 7) */}
                  <div className="mt-5 w-full max-w-md">
                    <label
                      htmlFor="keyboard-wedge-input"
                      className="mb-1.5 flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#0E6B4E]"
                    >
                      <QrCode className="h-4 w-4" />
                      <span>
                        حقل الماسح الخارجي جاهز (Enter / Tab للتأكيد الفوري)
                      </span>
                    </label>
                    <input
                      id="keyboard-wedge-input"
                      ref={wedgeInputRef}
                      type="text"
                      dir="ltr"
                      value={wedgeValue}
                      disabled={busy || isOffline}
                      data-testid="scanner-wedge-input"
                      onChange={(e) => setWedgeValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === "Tab") {
                          if (wedgeValue.trim()) {
                            e.preventDefault();
                            void handleUnifiedScan(
                              wedgeValue,
                              "keyboard_wedge"
                            );
                          }
                        }
                      }}
                      placeholder="DR-000521 أو SINDEAN:DOOR:DR-000521"
                      autoComplete="off"
                      spellCheck={false}
                      className="min-h-[58px] w-full rounded-2xl border-2 border-[#0E6B4E] bg-white px-4 text-center font-mono text-lg font-black text-[#171412] placeholder:text-stone-400 focus:ring-4 focus:ring-[#0E6B4E]/25 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                /* Manual Entry Mode (Section 10) */
                <div
                  data-testid="manual-entry-panel"
                  className="flex flex-1 flex-col items-center justify-center rounded-3xl border-2 border-[#0E6B4E] bg-[#FAF8F5] px-5 py-6 text-center"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#171412] text-[#D19A5E]">
                    <Keyboard className="h-9 w-9" />
                  </div>
                  <h2 className="mt-3 text-2xl font-black">
                    إدخال رقم الباب يدوياً
                  </h2>
                  <p className="mt-1 text-sm font-bold text-[#5C534B]">
                    أدخل معرف الباب مثل{" "}
                    <span dir="ltr" className="font-mono font-black text-[#171412]">
                      DR-000521
                    </span>{" "}
                    أو رمز QR الكامل
                  </p>

                  <form
                    className="mt-4 w-full max-w-md space-y-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleUnifiedScan(manualInput, "manual");
                    }}
                  >
                    <input
                      type="text"
                      dir="ltr"
                      autoFocus
                      value={manualInput}
                      onChange={(e) => {
                        setManualInput(e.target.value);
                        setManualErrorAr(null);
                      }}
                      data-testid="manual-door-input"
                      placeholder="DR-000521"
                      autoComplete="off"
                      className="min-h-[64px] w-full rounded-2xl border-2 border-[#171412] bg-white px-4 text-center font-mono text-2xl font-black text-[#171412] focus:border-[#0E6B4E] focus:ring-4 focus:ring-[#0E6B4E]/20 focus:outline-none"
                    />

                    {manualErrorAr && (
                      <div
                        role="alert"
                        data-testid="manual-input-error"
                        className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-extrabold text-rose-900"
                      >
                        {manualErrorAr}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <button
                        type="submit"
                        disabled={busy || isOffline}
                        data-testid="manual-verify-btn"
                        className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-5 text-lg font-black text-white shadow-md active:scale-[0.99] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-6 w-6" />
                        <span>تحقق من الباب</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualOpen(false);
                          setManualErrorAr(null);
                        }}
                        data-testid="manual-back-scan-btn"
                        className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border-2 border-[#171412] bg-white px-5 text-base font-black text-[#171412]"
                      >
                        <span>العودة للمسح</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* Bottom Glove-Friendly Scan Mode Buttons */}
              {!manualOpen && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={busy || isOffline}
                    data-testid="open-camera-btn"
                    onClick={() => {
                      setCameraForceUnsupported(false);
                      setCameraOpen(true);
                    }}
                    className="flex min-h-[64px] items-center justify-center gap-3 rounded-2xl bg-[#171412] px-6 text-lg font-black text-white shadow-sm active:scale-[0.99] disabled:opacity-45"
                  >
                    <Camera className="h-6 w-6 text-[#D19A5E]" />
                    <span>استخدام الكاميرا</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || isOffline}
                    data-testid="open-manual-btn"
                    onClick={() => {
                      setManualErrorAr(null);
                      setManualOpen(true);
                    }}
                    className="flex min-h-[64px] items-center justify-center gap-3 rounded-2xl border-2 border-[#171412] bg-[#FAF8F5] px-6 text-lg font-black text-[#171412] active:scale-[0.99] disabled:opacity-45"
                  >
                    <Keyboard className="h-6 w-6 text-[#0E6B4E]" />
                    <span>إدخال الرقم يدوياً</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* -----------------------------------------------------------------
              STATE 3 & 9: ELIGIBLE DOOR CARD / REWORK READY (Sections 13, 14, 21)
             ----------------------------------------------------------------- */}
          {(wsState === "DOOR_READY" || wsState === "REWORK_READY") &&
            selectedDoor && (
              <div
                data-testid="state-door-ready"
                className="flex flex-1 flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Rework Amber Alert Strip (Section 21!) */}
                  {selectedDoor.isRework && (
                    <div
                      data-testid="rework-alert-banner"
                      className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-3.5 text-amber-950"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-lg font-black">
                          <RefreshCw className="h-6 w-6 text-amber-700" />
                          <span>إعادة عمل — {workspace.station.stationFullTitleAr}</span>
                        </div>
                        {selectedDoor.activeRework && (
                          <span
                            dir="ltr"
                            className="rounded-lg bg-amber-200 px-2.5 py-0.5 font-mono text-xs font-black text-amber-950"
                          >
                            {selectedDoor.activeRework.reworkId}
                            {selectedDoor.activeRework.linkedQualityId
                              ? ` · ${selectedDoor.activeRework.linkedQualityId}`
                              : ""}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-extrabold">
                        {selectedDoor.activeRework?.reasonAr ??
                          "إعادة عمل معتمدة وفق المواصفات القياسية."}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-amber-900">
                        ستُسجّل عملية إعادة عمل مستقلة مع الاحتفاظ الكامل بسجل
                        العمليات والفحص السابق (المحاولة رقم{" "}
                        {selectedDoor.events.filter(
                          (e) =>
                            e.type === "OPERATION_COMPLETED" &&
                            e.stationCode === workspace.station.stationCode
                        ).length + 1}
                        ).
                      </p>
                    </div>
                  )}

                  {/* Main Door Identity + Dimensions Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3.5">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          dir="ltr"
                          data-testid="door-card-code"
                          className="font-mono text-3xl font-black tracking-tight text-[#171412] sm:text-4xl"
                        >
                          {selectedDoor.doorCode}
                        </span>
                        <span className="rounded-xl bg-[#0E6B4E]/15 px-3 py-1 text-xs font-black text-[#0E6B4E]">
                          {selectedDoor.specVersion}
                        </span>
                        {selectedDoor.priority === "urgent" && (
                          <span className="rounded-xl bg-rose-100 px-2.5 py-1 text-xs font-black text-rose-900">
                            أولوية عاجلة
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-bold text-[#5C534B]">
                        <span>
                          الطلب:{" "}
                          <strong dir="ltr" className="font-mono text-[#171412]">
                            {selectedDoor.orderCode}
                          </strong>
                        </span>
                        {selectedDoor.roomLocationAr && (
                          <>
                            <span>•</span>
                            <span>الموقع: {selectedDoor.roomLocationAr}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* HUGE Dimensions Callout (Most Prominent Spec per Section 13!) */}
                    <div
                      data-testid="door-card-dimensions"
                      className="rounded-2xl bg-[#171412] px-5 py-3 text-center text-white shadow-md"
                    >
                      <div className="text-[11px] font-bold text-[#D19A5E]">
                        المقاس المعتمد (عرض × ارتفاع)
                      </div>
                      <div
                        dir="ltr"
                        className="mt-0.5 font-mono text-3xl font-black tracking-tight sm:text-4xl"
                      >
                        {selectedDoor.widthMm} × {selectedDoor.heightMm}{" "}
                        <span className="text-lg font-bold text-stone-300">
                          mm
                        </span>
                      </div>
                      <div className="text-[11px] font-semibold text-stone-300">
                        {selectedDoor.widthMm} × {selectedDoor.heightMm} مم ·
                        سماكة الجدار {selectedDoor.wallThicknessMm} مم
                      </div>
                    </div>
                  </div>

                  {/* Visual Door SVG + Specs Grid */}
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-[auto_1fr]">
                    <div className="flex items-center justify-center rounded-2xl border-2 border-[#E3D9CB] bg-white p-3">
                      <StationDoorDiagram
                        modelCode={selectedDoor.modelCode}
                        colorCode={selectedDoor.colorCode}
                        openingDirectionCode={selectedDoor.openingDirectionCode}
                        openingDirectionAr={selectedDoor.openingDirectionAr}
                      />
                    </div>

                    <div className="flex flex-col justify-between gap-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        {/* Model */}
                        <div className="rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] p-3">
                          <div className="text-xs font-bold text-[#5C534B]">
                            الموديل
                          </div>
                          <div
                            data-testid="door-card-model"
                            className="mt-1 text-lg font-black text-[#171412]"
                          >
                            {MODEL_LABEL_AR[selectedDoor.modelCode]}
                          </div>
                        </div>

                        {/* Color Swatch */}
                        <div className="rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] p-3">
                          <div className="text-xs font-bold text-[#5C534B]">
                            اللون والتشطيب
                          </div>
                          <div className="mt-1 flex items-center gap-2.5">
                            <span
                              className="h-8 w-8 shrink-0 rounded-xl border-2 shadow-inner"
                              style={{
                                backgroundColor:
                                  COLOR_SWATCH_META[selectedDoor.colorCode]
                                    .baseHex,
                                borderColor:
                                  COLOR_SWATCH_META[selectedDoor.colorCode]
                                    .borderHex,
                              }}
                            />
                            <span
                              data-testid="door-card-color"
                              className="text-lg font-black text-[#171412]"
                            >
                              {selectedDoor.colorNameAr}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Important Operational Note (Section 13 — Prominent Callout!) */}
                      {selectedDoor.importantNoteAr ? (
                        <div
                          data-testid="door-card-important-note"
                          className="flex items-start gap-2.5 rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-amber-950"
                        >
                          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
                          <div className="text-sm font-black leading-snug">
                            {selectedDoor.importantNoteAr}
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3 text-sm font-bold text-[#5C534B]">
                          المدة المرجعية المتوقعة لمحطة{" "}
                          {workspace.station.stationNameAr}:{" "}
                          <strong className="text-[#171412]">
                            {workspace.station.defaultReferenceMinutes} دقيقة
                          </strong>{" "}
                          — تحقق من المواصفات ثم اضغط «ابدأ».
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Massive Glove-Friendly Start CTA (Section 14 — min 72px height!) */}
                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-[1fr_auto]">
                  <button
                    type="button"
                    disabled={busy || isOffline}
                    data-testid="station-start-btn"
                    onClick={() => void handleStartOperation()}
                    className="flex min-h-[76px] items-center justify-center gap-3 rounded-2xl bg-[#0E6B4E] px-8 text-2xl font-black text-white shadow-lg transition hover:bg-[#0a553d] active:scale-[0.99] disabled:opacity-50"
                  >
                    <Play className="h-8 w-8 fill-current" />
                    <span>{selectedDoor.isRework ? "ابدأ إعادة العمل" : "ابدأ"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    data-testid="door-ready-cancel-btn"
                    onClick={returnToWaitingScan}
                    className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border-2 border-[#171412] bg-white px-6 text-base font-black text-[#171412] active:scale-[0.99]"
                  >
                    <span>مسح باب آخر</span>
                  </button>
                </div>
              </div>
            )}

          {/* -----------------------------------------------------------------
              STATE 4: ACTIVE WORK (Sections 15, 16, 17, 19)
             ----------------------------------------------------------------- */}
          {wsState === "ACTIVE_WORK" && selectedDoor && activeTimer && (
            <div
              data-testid="state-active-work"
              className="flex flex-1 flex-col justify-between gap-4"
            >
              {!problemOpen ? (
                <>
                  {/* Persistent Essential Specs Header Strip (NEVER hidden during work!) */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <StationDoorDiagram
                        modelCode={selectedDoor.modelCode}
                        colorCode={selectedDoor.colorCode}
                        openingDirectionCode={selectedDoor.openingDirectionCode}
                        openingDirectionAr={selectedDoor.openingDirectionAr}
                        compact
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            dir="ltr"
                            data-testid="active-door-code"
                            className="font-mono text-2xl font-black text-[#171412]"
                          >
                            {selectedDoor.doorCode}
                          </span>
                          {selectedDoor.isRework && (
                            <span className="rounded-lg bg-amber-200 px-2.5 py-0.5 text-xs font-black text-amber-950">
                              إعادة عمل
                            </span>
                          )}
                          <span className="rounded-lg bg-[#0E6B4E]/15 px-2.5 py-0.5 text-xs font-extrabold text-[#0E6B4E]">
                            قيد التنفيذ
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-bold text-[#5C534B]">
                          <span>{MODEL_LABEL_AR[selectedDoor.modelCode]}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-3.5 w-3.5 rounded-xs border"
                              style={{
                                backgroundColor:
                                  COLOR_SWATCH_META[selectedDoor.colorCode]
                                    .baseHex,
                                borderColor:
                                  COLOR_SWATCH_META[selectedDoor.colorCode]
                                    .borderHex,
                              }}
                            />
                            <span>{selectedDoor.colorNameAr}</span>
                          </span>
                          <span>•</span>
                          <span>{selectedDoor.openingDirectionAr}</span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[#171412] px-4 py-2 text-center text-white">
                      <div
                        dir="ltr"
                        className="font-mono text-2xl font-black tracking-tight"
                      >
                        {selectedDoor.widthMm} × {selectedDoor.heightMm}
                      </div>
                      <div className="text-[11px] font-bold text-[#D19A5E]">
                        مم · {selectedDoor.roomLocationAr ?? selectedDoor.orderCode}
                      </div>
                    </div>
                  </div>

                  {/* Persistent Important Note during execution */}
                  {selectedDoor.importantNoteAr && (
                    <div className="flex items-center gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-black text-amber-950 sm:text-sm">
                      <AlertTriangle className="h-5 w-5 shrink-0 text-amber-700" />
                      <span>{selectedDoor.importantNoteAr}</span>
                    </div>
                  )}

                  {/* GIANT LIVE TIMESTAMP-DRIVEN TIMER + PROGRESS BAR */}
                  <div
                    data-testid="active-timer-card"
                    data-time-band={activeTimer.timeBand}
                    className={`flex flex-1 flex-col items-center justify-center rounded-3xl border-3 p-5 text-center ${
                      activeTimer.timeBand === "overrun"
                        ? "border-rose-500 bg-rose-50/80"
                        : activeTimer.timeBand === "warning"
                          ? "border-amber-500 bg-amber-50/75"
                          : "border-[#0E6B4E]/40 bg-[#FAF8F5]"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wide">
                      <Clock
                        className={`h-5 w-5 ${
                          activeTimer.timeBand === "overrun"
                            ? "text-rose-700"
                            : activeTimer.timeBand === "warning"
                              ? "text-amber-700"
                              : "text-[#0E6B4E]"
                        }`}
                      />
                      <span
                        className={
                          activeTimer.timeBand === "overrun"
                            ? "text-rose-900"
                            : activeTimer.timeBand === "warning"
                              ? "text-amber-950"
                              : "text-[#5C534B]"
                        }
                      >
                        {activeTimer.timeBand === "overrun"
                          ? `تجاوز الزمن المرجعي (+${activeTimer.overrunMinutes} دقيقة) — العملية ما تزال نشطة`
                          : activeTimer.timeBand === "warning"
                            ? "اقترب من المدة المرجعية"
                            : `زمن التشغيل الفعلي — ${workspace.station.stationFullTitleAr}`}
                      </span>
                    </div>

                    <div
                      dir="ltr"
                      data-testid="active-timer-display"
                      className={`mt-2 font-mono text-6xl font-black tracking-tight sm:text-7xl ${
                        activeTimer.timeBand === "overrun"
                          ? "text-rose-700"
                          : activeTimer.timeBand === "warning"
                            ? "text-amber-800"
                            : "text-[#171412]"
                      }`}
                    >
                      {activeTimer.formattedActive}
                    </div>

                    <p
                      data-testid="active-timer-comparison"
                      className="mt-2 text-base font-extrabold text-[#171412]"
                    >
                      {activeTimer.comparisonSentenceAr}
                    </p>

                    {/* Progress Bar (capped cleanly at 100% width visually!) */}
                    <div className="mt-4 w-full max-w-xl">
                      <div className="h-5 w-full overflow-hidden rounded-full bg-stone-200 p-0.5 shadow-inner">
                        <div
                          data-testid="active-timer-bar"
                          className={`h-full rounded-full transition-all duration-300 ${
                            activeTimer.timeBand === "overrun"
                              ? "bg-rose-600"
                              : activeTimer.timeBand === "warning"
                                ? "bg-amber-500"
                                : "bg-[#0E6B4E]"
                          }`}
                          style={{ width: `${activeTimer.barWidthPct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs font-bold text-[#5C534B]">
                        <span>0 د</span>
                        <span>
                          المرجعي: {activeTimer.expectedMinutes} دقيقة (
                          {activeTimer.progressPct}%)
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Actions: Massive «تم» clearly separated from «إبلاغ عن مشكلة» */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch sm:justify-between">
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      data-testid="station-complete-btn"
                      onClick={() => void handleCompleteOperation()}
                      className="flex min-h-[78px] flex-1 items-center justify-center gap-3 rounded-2xl bg-[#0E6B4E] px-8 text-3xl font-black text-white shadow-lg transition hover:bg-[#0a553d] active:scale-[0.99] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-9 w-9" />
                      <span>تم</span>
                    </button>

                    {/* Visual Spacer + Problem Reporting Button */}
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      data-testid="open-problem-panel-btn"
                      onClick={() => {
                        setProblemErrorAr(null);
                        setProblemOpen(true);
                      }}
                      className="flex min-h-[60px] items-center justify-center gap-2.5 rounded-2xl border-2 border-amber-500 bg-amber-50 px-6 text-lg font-black text-amber-950 hover:bg-amber-100 active:scale-[0.99] disabled:opacity-50 sm:min-w-[230px]"
                    >
                      <AlertTriangle className="h-6 w-6 text-amber-700" />
                      <span>إبلاغ عن مشكلة</span>
                    </button>
                  </div>
                </>
              ) : (
                /* INLINE LARGE PROBLEM REPORTING PANEL (Section 19 — No tiny dialog!) */
                <div
                  data-testid="problem-report-panel"
                  className="flex flex-1 flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#E3D9CB] pb-3">
                      <div className="flex items-center gap-2.5">
                        <AlertTriangle className="h-7 w-7 text-amber-600" />
                        <div>
                          <h2 className="text-xl font-black">
                            إبلاغ عن مشكلة — الباب{" "}
                            <span dir="ltr" className="font-mono">
                              {selectedDoor.doorCode}
                            </span>
                          </h2>
                          <p className="text-xs font-bold text-[#5C534B]">
                            سيتم تسجيل توقف تشغيلي وتجميد عداد التشغيل الفعلي دون
                            نقل الباب أو فقدان البيانات.
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Large Glove-Friendly Reason Tiles */}
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {STATION_STOP_REASONS.map((opt) => {
                        const selected = problemReason === opt.code;
                        return (
                          <button
                            key={opt.code}
                            type="button"
                            data-testid={`problem-reason-${opt.code}`}
                            onClick={() => {
                              setProblemReason(opt.code);
                              setProblemErrorAr(null);
                            }}
                            className={`flex min-h-[66px] flex-col justify-center rounded-2xl border-2 px-4 py-2.5 text-right transition ${
                              selected
                                ? "border-[#171412] bg-[#171412] text-white shadow-md"
                                : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-amber-500"
                            }`}
                          >
                            <div className="text-base font-black">
                              {opt.labelAr}
                            </div>
                            <div
                              className={`mt-0.5 text-[11px] font-semibold ${
                                selected ? "text-amber-300" : "text-[#5C534B]"
                              }`}
                            >
                              {opt.requiresManagerApproval
                                ? `يتطلب اعتماد ${opt.approvalOwnerAr}`
                                : opt.requiresNote
                                  ? "ملاحظة مختصرة إلزامية"
                                  : "قابل للاستئناف بعد المعالجة"}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Optional / Mandatory Brief Note */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="problem-note-input"
                        className="text-sm font-black"
                      >
                        ملاحظة مختصرة{" "}
                        {STATION_STOP_REASON_MAP[problemReason]?.requiresNote ? (
                          <span className="text-rose-700">(إلزامية)</span>
                        ) : (
                          <span className="text-[#5C534B]">(اختيارية)</span>
                        )}
                      </label>
                      <input
                        id="problem-note-input"
                        type="text"
                        value={problemNote}
                        onChange={(e) => {
                          setProblemNote(e.target.value);
                          setProblemErrorAr(null);
                        }}
                        data-testid="problem-note-input"
                        placeholder="وصف سريع للمشكلة إن لزم..."
                        className="min-h-[54px] w-full rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-4 text-base font-bold focus:border-[#171412] focus:outline-none"
                      />
                    </div>

                    {problemErrorAr && (
                      <div
                        role="alert"
                        data-testid="problem-report-error"
                        className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-sm font-extrabold text-rose-900"
                      >
                        {problemErrorAr}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                    <button
                      type="button"
                      disabled={busy || isOffline}
                      data-testid="confirm-report-problem-btn"
                      onClick={() => void handleReportProblem()}
                      className="flex min-h-[68px] items-center justify-center gap-2 rounded-2xl bg-amber-600 px-6 text-xl font-black text-white shadow-md hover:bg-amber-700 active:scale-[0.99] disabled:opacity-50"
                    >
                      <PauseCircle className="h-7 w-7" />
                      <span>تسجيل التوقف الآن</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      data-testid="cancel-problem-panel-btn"
                      onClick={() => setProblemOpen(false)}
                      className="flex min-h-[60px] items-center justify-center rounded-2xl border-2 border-[#171412] bg-white px-6 text-base font-black"
                    >
                      العودة للتشغيل
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* -----------------------------------------------------------------
              STATE 5: STOPPED MODE (Section 20 — Frozen active timer + Live stop timer!)
             ----------------------------------------------------------------- */}
          {wsState === "STOPPED" && selectedDoor && activeTimer && (
            <div
              data-testid="state-stopped"
              className="flex flex-1 flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-950">
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-600 text-white">
                      <PauseCircle className="h-9 w-9" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-amber-600 px-2.5 py-0.5 text-xs font-black text-white">
                          متوقف
                        </span>
                        <span
                          dir="ltr"
                          data-testid="stopped-door-code"
                          className="font-mono text-2xl font-black"
                        >
                          {selectedDoor.doorCode}
                        </span>
                      </div>
                      <p
                        data-testid="stopped-reason-text"
                        className="mt-1 text-base font-black"
                      >
                        السبب: {selectedDoor.activeStop?.reasonAr ?? "توقف تشغيلي"}
                      </p>
                      <div className="mt-0.5 text-xs font-bold text-amber-900">
                        المحطة: {workspace.station.stationNameAr} · العامل:{" "}
                        {selectedDoor.activeStop?.recordedBy ??
                          workspace.station.operatorName}{" "}
                        · بداية التوقف:{" "}
                        {selectedDoor.activeStop
                          ? formatRiyadhDateTime(selectedDoor.activeStop.startedAt)
                          : "—"}
                      </div>
                    </div>
                  </div>

                  {/* Live Stop Duration vs Frozen Active Processing Timer */}
                  <div className="flex gap-2.5">
                    <div className="rounded-2xl border-2 border-amber-400 bg-white px-4 py-2 text-center">
                      <div className="text-[11px] font-bold text-amber-900">
                        مدة التوقف الجارية
                      </div>
                      <div
                        dir="ltr"
                        data-testid="stopped-duration-display"
                        className="font-mono text-2xl font-black text-amber-800"
                      >
                        {activeTimer.formattedStopDuration}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-stone-300 bg-stone-100 px-4 py-2 text-center">
                      <div className="text-[11px] font-bold text-[#5C534B]">
                        التشغيل المتراكم (متجمد)
                      </div>
                      <div
                        dir="ltr"
                        data-testid="stopped-frozen-active-display"
                        className="font-mono text-2xl font-black text-[#171412]"
                      >
                        {activeTimer.formattedActive}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Resume Governance: Worker-Resolvable vs Admin-Gated Stop */}
                {(() => {
                  const needsAdmin = stopRequiresManagerApproval(
                    selectedDoor.activeStop
                  );
                  const canResume = !needsAdmin || roleMeta.canOverrideAdminStops;
                  const reasonMeta = selectedDoor.activeStop
                    ? STATION_STOP_REASON_MAP[selectedDoor.activeStop.reasonCode]
                    : null;
                  const presets = reasonMeta?.resolutionPresetsAr ?? [
                    "تمت معالجة العطل واستئناف العمل",
                    "تمت إزالة العائق التشغيلي",
                  ];

                  if (!canResume) {
                    return (
                      <div
                        data-testid="stopped-admin-gate-notice"
                        className="space-y-3 rounded-2xl border-2 border-rose-400 bg-rose-50 p-5 text-rose-950"
                      >
                        <div className="flex items-start gap-3">
                          <ShieldAlert className="mt-0.5 h-8 w-8 shrink-0 text-rose-700" />
                          <div className="space-y-1">
                            <h3 className="text-lg font-black">
                              يتطلب اعتماد المشرف / المستودع قبل الاستئناف
                            </h3>
                            <p className="text-sm font-bold leading-relaxed">
                              لا يمكن تجاوز هذا التوقف مباشرة من حساب العامل،
                              ولا يمكن إكمال عملية القص قبل معالجة السبب
                              واعتماده رسمياً.
                            </p>
                            {selectedDoor.activeStop?.escalatedAt && (
                              <p className="pt-1 text-xs font-black text-emerald-900">
                                ✓ تم إرسال إشعار متابعة للمشرف بتاريخ{" "}
                                {formatRiyadhDateTime(
                                  selectedDoor.activeStop.escalatedAt
                                )}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                          <button
                            type="button"
                            disabled={busy || isOffline}
                            data-testid="escalate-stop-btn"
                            onClick={() => void handleEscalateStop()}
                            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-rose-700 px-5 text-base font-black text-white shadow-md hover:bg-rose-800 disabled:opacity-50"
                          >
                            <BellRing className="h-5 w-5" />
                            <span>إرسال تنبيه للمشرف / المستودع</span>
                          </button>
                          <button
                            type="button"
                            onClick={returnToWaitingScan}
                            data-testid="stopped-scan-another-btn"
                            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border-2 border-[#171412] bg-white px-5 text-base font-black text-[#171412]"
                          >
                            <span>العودة لمسح باب آخر</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      data-testid="stopped-resume-panel"
                      className="space-y-3 rounded-2xl border-2 border-[#E3D9CB] bg-[#FAF8F5] p-4"
                    >
                      <div className="text-sm font-black">
                        سجّل إجراء المعالجة لاستئناف العمل (مع حفظ سجل التوقف
                        والزمن السابق):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {presets.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setResumeNote(p);
                              setResumeErrorAr(null);
                            }}
                            className={`min-h-[46px] rounded-xl border-2 px-3.5 text-xs font-black transition sm:text-sm ${
                              resumeNote === p
                                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                                : "border-[#E3D9CB] bg-white text-[#171412] hover:border-[#0E6B4E]"
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={resumeNote}
                        onChange={(e) => {
                          setResumeNote(e.target.value);
                          setResumeErrorAr(null);
                        }}
                        data-testid="resume-note-input"
                        placeholder="مثال: تمت معالجة العطل وإعادة المعايرة..."
                        className="min-h-[52px] w-full rounded-2xl border-2 border-[#E3D9CB] bg-white px-4 text-sm font-bold focus:border-[#0E6B4E] focus:outline-none"
                      />
                      {resumeErrorAr && (
                        <div
                          role="alert"
                          data-testid="resume-error-msg"
                          className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-extrabold text-rose-900"
                        >
                          {resumeErrorAr}
                        </div>
                      )}
                      <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-[1fr_auto]">
                        <button
                          type="button"
                          disabled={busy || isOffline}
                          data-testid="station-resume-btn"
                          onClick={() => void handleResumeOperation()}
                          className="flex min-h-[72px] items-center justify-center gap-3 rounded-2xl bg-[#0E6B4E] px-6 text-xl font-black text-white shadow-lg hover:bg-[#0a553d] active:scale-[0.99] disabled:opacity-50"
                        >
                          <Play className="h-7 w-7 fill-current" />
                          <span>استئناف العمل</span>
                        </button>
                        <button
                          type="button"
                          onClick={returnToWaitingScan}
                          className="flex min-h-[60px] items-center justify-center rounded-2xl border-2 border-[#171412] bg-white px-5 text-base font-black"
                        >
                          مسح باب آخر
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* -----------------------------------------------------------------
              STATE 6: HUGE SUCCESS CONFIRMATION + AUTO-RETURN (Section 18)
             ----------------------------------------------------------------- */}
          {wsState === "SUCCESS" && successState && (
            <div
              data-testid="state-success"
              className="flex flex-1 flex-col items-center justify-center rounded-3xl border-3 border-[#0E6B4E] bg-emerald-50 p-6 text-center text-emerald-950"
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#0E6B4E] text-white shadow-xl">
                <CheckCircle2 className="h-16 w-16" />
              </div>
              <h2 className="mt-5 text-3xl font-black sm:text-4xl">
                تم تسجيل إكمال {successState.stationNameAr}
              </h2>
              <p
                data-testid="success-destination-line"
                className="mt-3 text-xl font-black text-[#0E6B4E] sm:text-2xl"
              >
                الباب{" "}
                <span dir="ltr" className="font-mono">
                  {successState.doorCode}
                </span>{" "}
                — {successState.nextDestinationAr}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-3 text-sm font-extrabold text-emerald-900">
                <span className="rounded-xl bg-white px-4 py-1.5 shadow-xs">
                  المدة الفعلية: {successState.actualMinutes} دقيقة (المرجعي{" "}
                  {successState.referenceMinutes} د)
                </span>
                {successState.wasRework && (
                  <span className="rounded-xl bg-amber-100 px-4 py-1.5 text-amber-950">
                    اكتملت إعادة العمل — يتبع مسار الفحص المعتمد
                  </span>
                )}
              </div>
              <p className="mt-3 text-xs font-bold text-emerald-800">
                تم حفظ الحدث وتحديث لوحة الإنتاج — ستعود الشاشة تلقائياً للمسح
                خلال ثوانٍ.
              </p>
              <button
                type="button"
                onClick={returnToWaitingScan}
                data-testid="success-next-btn"
                className="mt-6 flex min-h-[68px] min-w-[240px] items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-8 text-2xl font-black text-white shadow-lg hover:bg-[#0a553d] active:scale-[0.99]"
              >
                <span>التالي</span>
                <ArrowLeft className="h-7 w-7" />
              </button>
            </div>
          )}

          {/* -----------------------------------------------------------------
              STATE 7: HUGE RED REJECTION OVERLAY (Section 12 & Scenario 4, 5, 6)
             ----------------------------------------------------------------- */}
          {wsState === "REJECTED" && rejectionState && (
            <div
              data-testid="state-rejected"
              role="alert"
              className="sindean-reject-shake flex flex-1 flex-col items-center justify-center rounded-3xl border-4 border-rose-600 bg-rose-50 p-6 text-center text-rose-950"
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-full bg-rose-600 text-white shadow-xl">
                <AlertOctagon className="h-16 w-16" />
              </div>
              <h2
                data-testid="rejected-headline"
                className="mt-5 text-3xl font-black text-rose-900 sm:text-4xl"
              >
                {rejectionState.headlineAr}
              </h2>
              {rejectionState.locationLabelAr && (
                <p
                  data-testid="rejected-location-line"
                  className="mt-3 rounded-2xl bg-rose-600 px-6 py-2.5 text-xl font-black text-white shadow-md sm:text-2xl"
                >
                  {rejectionState.locationLabelAr}
                </p>
              )}
              <div
                dir="ltr"
                data-testid="rejected-door-code"
                className="mt-4 rounded-xl border-2 border-rose-300 bg-white px-5 py-2 font-mono text-2xl font-black text-rose-950"
              >
                {rejectionState.scannedCode}
              </div>
              <p className="mt-3 max-w-lg text-base font-bold text-rose-900">
                {rejectionState.detailAr}
              </p>

              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {rejectionState.conflictActiveDoorCode && (
                  <button
                    type="button"
                    data-testid="rejected-return-active-btn"
                    onClick={() => {
                      const activeCode = rejectionState.conflictActiveDoorCode!;
                      clearAutoReturn();
                      setSelectedDoorCode(activeCode);
                      setRejectionState(null);
                      setWsState("ACTIVE_WORK");
                    }}
                    className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-[#0E6B4E] px-7 text-lg font-black text-white shadow-lg"
                  >
                    <Play className="h-6 w-6 fill-current" />
                    <span>
                      العودة للعملية النشطة ({rejectionState.conflictActiveDoorCode})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={returnToWaitingScan}
                  data-testid="rejected-scan-another-btn"
                  className="flex min-h-[64px] min-w-[230px] items-center justify-center gap-2 rounded-2xl bg-rose-700 px-8 text-xl font-black text-white shadow-lg hover:bg-rose-800 active:scale-[0.99]"
                >
                  <ScanLine className="h-6 w-6" />
                  <span>امسح باباً آخر</span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ===================================================================
            3. COLLAPSIBLE INCOMING DOORS SIDE PANEL (Section 22 & Scenario 14)
           =================================================================== */}
        {queueOpen && (
          <aside
            data-testid="incoming-queue-panel"
            className="flex w-full shrink-0 flex-col rounded-2xl border-2 border-[#E3D9CB] bg-white p-4 shadow-sm lg:w-[320px] xl:w-[360px] dark:border-[#2F2924] dark:bg-[#1B1815]"
          >
            <div className="flex items-center justify-between border-b border-[#E3D9CB] pb-3 dark:border-[#2F2924]">
              <div>
                <h2 className="font-display text-base font-black text-[#171412] dark:text-white">
                  الأبواب القادمة إلى محطتك
                </h2>
                <p className="text-[11px] font-bold text-[#5C534B]">
                  مؤهلة لبدء {workspace.station.stationNameAr} ({workspace.incomingQueue.length} باب)
                </p>
              </div>
              <button
                type="button"
                onClick={toggleQueuePanel}
                aria-label="طي قائمة الأبواب القادمة"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded-xl border border-[#E3D9CB] text-[#5C534B] hover:bg-[#FAF8F5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {workspace.incomingQueue.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-8 text-center text-sm font-bold text-[#5C534B]">
                <CheckCircle2 className="mb-2 h-10 w-10 text-[#0E6B4E]/50" />
                <p>لا توجد أبواب منتظرة في طابور {workspace.station.stationNameAr} حالياً.</p>
              </div>
            ) : (
              <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto">
                {visibleIncomingDoors.map((door) => {
                  const waitMs = Math.max(
                    0,
                    nowMs - (Date.parse(door.enteredLocationAt) || nowMs)
                  );
                  const swatch = COLOR_SWATCH_META[door.colorCode];
                  const isCurrentlyPreviewed =
                    selectedDoorCode === door.doorCode &&
                    (wsState === "DOOR_READY" || wsState === "REWORK_READY");

                  return (
                    <button
                      key={door.doorCode}
                      type="button"
                      disabled={busy || isOffline}
                      data-testid={`incoming-door-${door.doorCode}`}
                      onClick={() =>
                        void handleUnifiedScan(door.doorCode, "queue_select")
                      }
                      className={`w-full rounded-2xl border-2 p-3 text-right transition active:scale-[0.99] disabled:opacity-45 ${
                        door.isRework
                          ? "border-amber-400 bg-amber-50/75 hover:border-amber-600"
                          : isCurrentlyPreviewed
                            ? "border-[#0E6B4E] bg-emerald-50/60"
                            : "border-[#EAE2D6] bg-[#FAF8F5] hover:border-[#0E6B4E]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-base font-black text-[#171412]"
                        >
                          {door.doorCode}
                        </span>
                        <div className="flex items-center gap-1">
                          {door.isRework && (
                            <span className="rounded-md bg-amber-500 px-2 py-0.5 text-[10px] font-black text-white">
                              إعادة عمل
                            </span>
                          )}
                          {door.priority === "urgent" && !door.isRework && (
                            <span className="rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">
                              عاجل
                            </span>
                          )}
                          {door.priority === "high" && !door.isRework && (
                            <span className="rounded-md bg-[#B87A3D] px-2 py-0.5 text-[10px] font-black text-white">
                              مرتفع
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-1 flex items-center justify-between text-xs font-bold text-[#171412]">
                        <span>{door.modelCode}</span>
                        <span dir="ltr" className="font-mono font-black">
                          {door.widthMm}×{door.heightMm} مم
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-[#5C534B]">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="inline-block h-3 w-3 rounded-xs border"
                            style={{
                              backgroundColor: swatch.baseHex,
                              borderColor: swatch.borderHex,
                            }}
                          />
                          <span>{door.colorNameAr}</span>
                          <span>·</span>
                          <span dir="ltr" className="font-mono">
                            {door.orderCode.replace("ORD-2026-", "#")}
                          </span>
                        </span>
                        <span className="font-bold text-[#99612B]">
                          انتظار {formatShortMinutesAr(waitMs)}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* Expand / Collapse beyond default 5 doors */}
                {(hiddenIncomingCount > 0 || showAllIncoming) &&
                  workspace.incomingQueue.length >
                    STATION_TIMING_CONFIG.defaultIncomingVisibleCount && (
                    <button
                      type="button"
                      data-testid="toggle-more-incoming-btn"
                      onClick={() => setShowAllIncoming((s) => !s)}
                      className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#B87A3D] bg-[#FAF4EC] text-xs font-black text-[#7B4C1F] hover:bg-[#F3E6D4]"
                    >
                      {showAllIncoming ? (
                        <>
                          <ChevronUp className="h-4 w-4" />
                          <span>عرض أول 5 أبواب فقط</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-4 w-4" />
                          <span>
                            عرض المزيد (+{hiddenIncomingCount} باب إضافي)
                          </span>
                        </>
                      )}
                    </button>
                  )}
              </div>
            )}
          </aside>
        )}
      </main>

      {/* Camera QR Scanner Modal (Section 9) */}
      <CameraQrModal
        open={cameraOpen}
        forceUnsupportedPreview={cameraForceUnsupported}
        onDetected={(code) => {
          setCameraOpen(false);
          void handleUnifiedScan(code, "camera_qr");
        }}
        onSwitchToManual={() => setManualOpen(true)}
        onClose={() => {
          setCameraOpen(false);
          setCameraForceUnsupported(false);
        }}
      />

      {/* Hidden-by-Default Demo & Simulation Tools Drawer (Sections 31, 32, 35) */}
      <StationToolsDrawer
        open={toolsOpen}
        workspace={workspace}
        role={role}
        simulatedOffline={simulatedOffline}
        activeDoorCode={activeTerminalDoorCode}
        busy={busy}
        onClose={() => setToolsOpen(false)}
        onSimulateScan={(code) => void handleUnifiedScan(code, "demo")}
        onTriggerOverrun={() => void handleTriggerOverrun()}
        onToggleOffline={() => setSimulatedOffline((o) => !o)}
        onPreviewCameraUnsupported={() => {
          setCameraForceUnsupported(true);
          setCameraOpen(true);
        }}
        onSwitchStation={(st) => void fetchStationWorkspace(st, role)}
        onSwitchRole={(nextRole) =>
          void fetchStationWorkspace(workspace.station.stationCode, nextRole)
        }
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onResetDemo={handleResetDemo}
      />

      {/* Quick Operator Help Modal */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="station-help-modal"
          onClick={() => setHelpOpen(false)}
        >
          <div
            className="w-full max-w-lg space-y-4 rounded-3xl border-2 border-[#E3D9CB] bg-[#FAF8F5] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black">
                دليل التشغيل السريع — {workspace.station.stationFullTitleAr}
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#E3D9CB] bg-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="space-y-2.5 text-sm font-bold text-[#171412]">
              <li className="rounded-xl bg-white p-3">
                1. امسح ملصق الباب بالماسح الخارجي أو الكاميرا أو اختره من قائمة
                «الأبواب القادمة».
              </li>
              <li className="rounded-xl bg-white p-3">
                2. تحقق من المقاس والموديل واللون واتجاه الفتح والملاحظات، ثم
                اضغط «ابدأ».
              </li>
              <li className="rounded-xl bg-white p-3">
                3. عند انتهاء القص اضغط «تم» لنقل الباب إلى «بانتظار الخط الآلي»
                والعودة تلقائياً للمسح.
              </li>
              <li className="rounded-xl bg-white p-3">
                4. عند حدوث عطل أو نقص مادة اضغط «إبلاغ عن مشكلة» لتجميد العداد
                وحفظ حقك التشغيلي.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="min-h-[56px] w-full rounded-2xl bg-[#0E6B4E] text-base font-black text-white"
            >
              فهمت — العودة للمحطة
            </button>
          </div>
        </div>
      )}

      {/* Fixed Non-Occluding Bottom-Left Toast (Zero Layout Shift!) */}
      {toast && (
        <div
          role="status"
          data-testid="station-toast"
          className={`fixed bottom-4 left-4 z-50 flex max-w-md items-center gap-2.5 rounded-2xl border-2 px-4 py-3 text-sm font-black shadow-2xl ${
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
            className="rounded-lg p-1 hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
