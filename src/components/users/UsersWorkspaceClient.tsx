"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Factory,
  FileJson,
  Filter,
  History,
  KeyRound,
  Laptop,
  Lock,
  Pencil,
  Power,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanDataTableFrame,
  SindeanKpiCard,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
  type SindeanKpiTone,
} from "@/components/ui";
import { formatRiyadhClock } from "@/domain/production-board/engine";
import {
  IAM_ROLES,
  IAM_ROLE_ORDER,
  IAM_USER_STATUS_META,
  IAM_WORKSPACE_TABS,
} from "@/domain/users/config";
import {
  formatRiyadhLastLogin,
  getUserInitials,
} from "@/domain/users/engine";
import type {
  DisableReasonCode,
  IamAccountType,
  IamExportBundle,
  IamRoleKey,
  IamUserDto,
  IamUserStatus,
  IamUsersWorkspaceResponse,
  IamWorkspaceTabKey,
} from "@/domain/users/types";
import type {
  IamUsersActionPayload,
  IamUsersActionResult,
} from "@/lib/db/users-service";
import { AuditAndSessionsPanel, UsersImportExportModal } from "./AuditAndIoPanels";
import { PermissionMatrixPanel } from "./PermissionMatrixPanel";
import { UserDetailsDrawer } from "./UserDetailsDrawer";
import {
  CreateEditUserModal,
  DisableUserModal,
  OneTimeTempPasswordModal,
  ReactivateUserModal,
  ResetPasswordConfirmModal,
  RevokeAllSessionsModal,
} from "./UserFormAndSecurityModals";

interface UsersWorkspaceClientProps {
  initialWorkspace: IamUsersWorkspaceResponse;
  initialTab?: IamWorkspaceTabKey;
}

interface ToastItem {
  id: number;
  kind: "success" | "error";
  text: string;
}

const PREFS_KEY = "sindean_users_iam_prefs_v1";

export function UsersWorkspaceClient({
  initialWorkspace,
  initialTab = "users",
}: UsersWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<IamUsersWorkspaceResponse>(initialWorkspace);
  const [actingRole, setActingRole] = useState<IamRoleKey>(
    initialWorkspace.actingRole
  );
  const [activeTab, setActiveTab] = useState<IamWorkspaceTabKey>(initialTab);
  const [matrixFocusRole, setMatrixFocusRole] = useState<IamRoleKey | null>(
    null
  );

  // Shell & Theme (synced globally across SINDEAN screens)
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [maskMobiles, setMaskMobiles] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(true);
  const [busy, setBusy] = useState(false);

  // Deterministic live Riyadh clock initialized from server generatedAt (Rule 4)
  const initialMs = useMemo(() => {
    const t = Date.parse(initialWorkspace.generatedAt);
    return Number.isFinite(t) ? t : 1795400000000;
  }, [initialWorkspace.generatedAt]);
  const [nowMs, setNowMs] = useState(initialMs);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PREFS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          maskMobiles?: boolean;
        };
        if (typeof parsed.maskMobiles === "boolean")
          setMaskMobiles(parsed.maskMobiles);
      }
    } catch {
      // localStorage optional fallback
    }
  }, []);

  // Fixed-corner Toast Stack (ZERO layout shift!)
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((kind: "success" | "error", text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, kind, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  // Directory Search, 9 Filters & 5 Sorts (Section 7)
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<IamRoleKey | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<IamUserStatus | "ALL">("ALL");
  const [accountTypeFilter, setAccountTypeFilter] = useState<
    IamAccountType | "ALL"
  >("ALL");
  const [stationFilter, setStationFilter] = useState<string>("ALL");
  const [distributorFilter, setDistributorFilter] = useState<string>("ALL");
  const [customerFilter, setCustomerFilter] = useState<string>("ALL");
  const [lastLoginFilter, setLastLoginFilter] = useState<
    "ALL" | "TODAY" | "NEVER" | "OLDER_7D"
  >("ALL");
  const [activeSessionsOnly, setActiveSessionsOnly] = useState(false);
  const [needsActivationOnly, setNeedsActivationOnly] = useState(false);
  const [sortBy, setSortBy] = useState<
    "name" | "createdAt" | "lastLoginAt" | "role" | "status"
  >("name");

  // Drawers & Modals
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userFormModal, setUserFormModal] = useState<{
    open: boolean;
    mode: "create" | "edit";
    user: IamUserDto | null;
  }>({ open: false, mode: "create", user: null });
  const [resetTarget, setResetTarget] = useState<IamUserDto | null>(null);
  const [disableTarget, setDisableTarget] = useState<IamUserDto | null>(null);
  const [reactivateTarget, setReactivateTarget] = useState<IamUserDto | null>(
    null
  );
  const [revokeAllTarget, setRevokeAllTarget] = useState<IamUserDto | null>(
    null
  );
  const [ioOpen, setIoOpen] = useState(false);

  // Ephemeral One-Time Temporary Password State (NEVER persisted anywhere; wiped on close!)
  const [tempCredModal, setTempCredModal] = useState<{
    open: boolean;
    titleAr: string;
    tempPassword: string | null;
    warningAr: string;
  }>({ open: false, titleAr: "", tempPassword: null, warningAr: "" });

  const selectedUser = useMemo(
    () => workspace.users.find((u) => u.userId === selectedUserId) ?? null,
    [workspace.users, selectedUserId]
  );

  // Switch active role (server re-filters data & enforces RBAC!)
  const reloadWorkspace = useCallback(
    async (nextRole: IamRoleKey) => {
      setBusy(true);
      try {
        const res = await fetch(`/api/users?role=${nextRole}`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error("تعذر تحميل بيانات مركز المستخدمين.");
        const data = (await res.json()) as IamUsersWorkspaceResponse;
        setWorkspace(data);
        setActingRole(nextRole);
        setSelectedUserId(null);
      } catch (err) {
        notify("error", err instanceof Error ? err.message : "تعذر التحديث");
      } finally {
        setBusy(false);
      }
    },
    [notify]
  );

  const runAction = useCallback(
    async (
      payload: IamUsersActionPayload
    ): Promise<IamUsersActionResult | null> => {
      setBusy(true);
      try {
        const res = await fetch("/api/users/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as IamUsersActionResult & {
          error?: string;
        };
        if (!res.ok) {
          notify("error", data.error ?? "تعذر تنفيذ الإجراء.");
          return null;
        }
        setWorkspace(data.workspace);
        notify("success", data.messageAr);
        return data;
      } catch (err) {
        notify(
          "error",
          err instanceof Error ? err.message : "خطأ غير متوقع في الاتصال"
        );
        return null;
      } finally {
        setBusy(false);
      }
    },
    [notify]
  );

  const clearAllFilters = useCallback(() => {
    setSearchQuery("");
    setRoleFilter("ALL");
    setStatusFilter("ALL");
    setAccountTypeFilter("ALL");
    setStationFilter("ALL");
    setDistributorFilter("ALL");
    setCustomerFilter("ALL");
    setLastLoginFilter("ALL");
    setActiveSessionsOnly(false);
    setNeedsActivationOnly(false);
  }, []);

  // Active Filter Chips (Section 7)
  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (searchQuery.trim()) {
      chips.push({
        key: "q",
        label: `بحث: ${searchQuery.trim()}`,
        clear: () => setSearchQuery(""),
      });
    }
    if (roleFilter !== "ALL") {
      chips.push({
        key: "role",
        label: `الدور: ${IAM_ROLES[roleFilter].nameAr}`,
        clear: () => setRoleFilter("ALL"),
      });
    }
    if (statusFilter !== "ALL") {
      chips.push({
        key: "status",
        label: `الحالة: ${IAM_USER_STATUS_META[statusFilter].labelAr}`,
        clear: () => setStatusFilter("ALL"),
      });
    }
    if (accountTypeFilter !== "ALL") {
      chips.push({
        key: "type",
        label: `النوع: ${accountTypeFilter === "EXTERNAL" ? "خارجي" : "داخلي"}`,
        clear: () => setAccountTypeFilter("ALL"),
      });
    }
    if (stationFilter !== "ALL") {
      const st = workspace.stations.find((s) => s.stationCode === stationFilter);
      chips.push({
        key: "station",
        label: `المحطة: ${st?.stationNameAr ?? stationFilter}`,
        clear: () => setStationFilter("ALL"),
      });
    }
    if (distributorFilter !== "ALL") {
      const acc = workspace.commercialAccounts.find(
        (a) => a.accountId === distributorFilter
      );
      chips.push({
        key: "dist",
        label: `الموزع: ${acc?.displayName ?? distributorFilter}`,
        clear: () => setDistributorFilter("ALL"),
      });
    }
    if (customerFilter !== "ALL") {
      const acc = workspace.commercialAccounts.find(
        (a) => a.accountId === customerFilter
      );
      chips.push({
        key: "cust",
        label: `العميل: ${acc?.displayName ?? customerFilter}`,
        clear: () => setCustomerFilter("ALL"),
      });
    }
    if (lastLoginFilter !== "ALL") {
      const lbl =
        lastLoginFilter === "NEVER"
          ? "لم يسجل دخولاً بعد"
          : lastLoginFilter === "TODAY"
            ? "دخول خلال 24 ساعة"
            : "أكثر من 7 أيام";
      chips.push({
        key: "login",
        label: `آخر دخول: ${lbl}`,
        clear: () => setLastLoginFilter("ALL"),
      });
    }
    if (activeSessionsOnly) {
      chips.push({
        key: "sessions",
        label: "لديه جلسات نشطة",
        clear: () => setActiveSessionsOnly(false),
      });
    }
    if (needsActivationOnly) {
      chips.push({
        key: "activation",
        label: "يحتاج تفعيل/تغيير كلمة مرور",
        clear: () => setNeedsActivationOnly(false),
      });
    }
    return chips;
  }, [
    searchQuery,
    roleFilter,
    statusFilter,
    accountTypeFilter,
    stationFilter,
    distributorFilter,
    customerFilter,
    lastLoginFilter,
    activeSessionsOnly,
    needsActivationOnly,
    workspace.stations,
    workspace.commercialAccounts,
  ]);

  // Filtered & Sorted Users Directory
  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = workspace.users.filter((u) => {
      if (roleFilter !== "ALL" && u.roleId !== roleFilter) return false;
      if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
      if (accountTypeFilter !== "ALL" && u.accountType !== accountTypeFilter)
        return false;
      if (
        stationFilter !== "ALL" &&
        u.assignedStationCode !== stationFilter
      )
        return false;
      if (
        distributorFilter !== "ALL" &&
        u.linkedDistributorId !== distributorFilter
      )
        return false;
      if (customerFilter !== "ALL" && u.linkedCustomerId !== customerFilter)
        return false;
      if (activeSessionsOnly && u.activeSessionsCount === 0) return false;
      if (
        needsActivationOnly &&
        u.status !== "pending_activation" &&
        !u.mustChangePassword
      )
        return false;

      if (lastLoginFilter === "NEVER" && u.lastLoginAt !== null) return false;
      if (lastLoginFilter === "TODAY") {
        if (!u.lastLoginAt) return false;
        if (nowMs - Date.parse(u.lastLoginAt) > 24 * 3_600_000) return false;
      }
      if (lastLoginFilter === "OLDER_7D") {
        if (!u.lastLoginAt) return false;
        if (nowMs - Date.parse(u.lastLoginAt) < 7 * 86_400_000) return false;
      }

      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q) ||
        u.mobile.toLowerCase().includes(q) ||
        u.normalizedMobile.toLowerCase().includes(q) ||
        u.roleNameAr.toLowerCase().includes(q) ||
        u.roleId.toLowerCase().includes(q) ||
        (u.assignedStationNameAr ?? "").toLowerCase().includes(q) ||
        (u.linkedDistributorNameAr ?? "").toLowerCase().includes(q) ||
        (u.linkedCustomerNameAr ?? "").toLowerCase().includes(q)
      );
    });

    const statusWeight: Record<IamUserStatus, number> = {
      active: 1,
      pending_activation: 2,
      disabled: 3,
    };

    return list.slice().sort((a, b) => {
      switch (sortBy) {
        case "name":
          return a.fullName.localeCompare(b.fullName, "ar");
        case "createdAt":
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        case "lastLoginAt": {
          const ta = a.lastLoginAt ? Date.parse(a.lastLoginAt) : -1;
          const tb = b.lastLoginAt ? Date.parse(b.lastLoginAt) : -1;
          return tb - ta;
        }
        case "role":
          return (
            IAM_ROLE_ORDER.indexOf(a.roleId) - IAM_ROLE_ORDER.indexOf(b.roleId)
          );
        case "status":
          return statusWeight[a.status] - statusWeight[b.status];
      }
    });
  }, [
    workspace.users,
    searchQuery,
    roleFilter,
    statusFilter,
    accountTypeFilter,
    stationFilter,
    distributorFilter,
    customerFilter,
    lastLoginFilter,
    activeSessionsOnly,
    needsActivationOnly,
    sortBy,
    nowMs,
  ]);

  // Action Handlers
  const handleCreateOrEditSubmit = async (data: {
    targetUserId?: string;
    fullName: string;
    mobile: string;
    email: string;
    roleId: IamRoleKey;
    assignedStationId: string | null;
    assignedStationCode: "CLADDING" | "CUTTING" | "AUTO_LINE" | "FRAMES" | "PACKAGING" | null;
    linkedDistributorId: string | null;
    linkedCustomerId: string | null;
    salesScopeId: string | null;
    notesAr: string;
    changeReasonAr: string;
    idempotencyKey: string;
  }) => {
    if (userFormModal.mode === "create") {
      const res = await runAction({
        action: "CREATE_USER",
        role: actingRole,
        idempotencyKey: data.idempotencyKey,
        fullName: data.fullName,
        mobile: data.mobile,
        email: data.email || null,
        roleId: data.roleId,
        assignedStationId: data.assignedStationId,
        assignedStationCode: data.assignedStationCode,
        linkedDistributorId: data.linkedDistributorId,
        linkedCustomerId: data.linkedCustomerId,
        salesScopeId: data.salesScopeId,
        notesAr: data.notesAr || null,
      });
      if (res) {
        setUserFormModal({ open: false, mode: "create", user: null });
        if (res.oneTimeTempPassword) {
          setTempCredModal({
            open: true,
            titleAr: "تم إنشاء المستخدم في بيانات النظام",
            tempPassword: res.oneTimeTempPassword,
            warningAr: res.tempPasswordWarningAr ?? "",
          });
        }
      }
    } else if (data.targetUserId) {
      const res = await runAction({
        action: "UPDATE_USER",
        role: actingRole,
        idempotencyKey: data.idempotencyKey,
        targetUserId: data.targetUserId,
        fullName: data.fullName,
        mobile: data.mobile,
        email: data.email || null,
        roleId: data.roleId,
        assignedStationId: data.assignedStationId,
        assignedStationCode: data.assignedStationCode,
        linkedDistributorId: data.linkedDistributorId,
        linkedCustomerId: data.linkedCustomerId,
        salesScopeId: data.salesScopeId,
        notesAr: data.notesAr || null,
        changeReasonAr: data.changeReasonAr || null,
      });
      if (res) {
        setUserFormModal({ open: false, mode: "edit", user: null });
      }
    }
  };

  const handleResetPasswordConfirm = async (payload: {
    targetUserId: string;
    reasonAr: string;
    confirmSensitiveAdminReset: boolean;
    idempotencyKey: string;
  }) => {
    const res = await runAction({
      action: "RESET_PASSWORD",
      role: actingRole,
      ...payload,
    });
    if (res) {
      setResetTarget(null);
      if (res.oneTimeTempPassword) {
        setTempCredModal({
          open: true,
          titleAr: "تمت إعادة تعيين كلمة المرور بنجاح",
          tempPassword: res.oneTimeTempPassword,
          warningAr: res.tempPasswordWarningAr ?? "",
        });
      }
    }
  };

  const handleDisableConfirm = async (payload: {
    targetUserId: string;
    reasonCode: DisableReasonCode;
    reasonDetailsAr: string;
    idempotencyKey: string;
  }) => {
    const res = await runAction({
      action: "DISABLE_USER",
      role: actingRole,
      ...payload,
    });
    if (res) setDisableTarget(null);
  };

  const handleReactivateConfirm = async (payload: {
    targetUserId: string;
    reasonAr: string;
    requirePasswordChange: boolean;
    idempotencyKey: string;
  }) => {
    const res = await runAction({
      action: "REACTIVATE_USER",
      role: actingRole,
      ...payload,
    });
    if (res) setReactivateTarget(null);
  };

  const handleRevokeAllConfirm = async (payload: {
    targetUserId: string;
    reasonAr: string;
    idempotencyKey: string;
  }) => {
    const res = await runAction({
      action: "REVOKE_ALL_SESSIONS",
      role: actingRole,
      ...payload,
    });
    if (res) setRevokeAllTarget(null);
  };

  const handleRevokeSingleSession = async (sessionId: string) => {
    await runAction({
      action: "REVOKE_SESSION",
      role: actingRole,
      sessionId,
      reasonAr: "إبطال جلسة تجريبية من مركز إدارة المستخدمين",
    });
  };

  const handleSimulateActivation = async (user: IamUserDto) => {
    await runAction({
      action: "SIMULATE_COMPLETE_ACTIVATION",
      role: actingRole,
      targetUserId: user.userId,
    });
  };

  const handleExport = async (
    mode: "STANDARD" | "LIGHTWEIGHT_PRIVACY"
  ): Promise<IamExportBundle | null> => {
    const res = await runAction({
      action: "EXPORT_JSON",
      role: actingRole,
      mode,
    });
    return res?.exportBundle ?? null;
  };

  const handleImport = async (rawJsonText: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/users/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "IMPORT_JSON",
          role: actingRole,
          rawJsonText,
        }),
      });
      const data = (await res.json()) as IamUsersActionResult & {
        error?: string;
        meta?: { errors?: string[]; conflicts?: string[] };
      };
      if (!res.ok) {
        notify("error", data.error ?? "فشل استيراد JSON.");
        return { ok: false, error: data.error, details: data.meta };
      }
      setWorkspace(data.workspace);
      notify("success", data.messageAr);
      return { ok: true };
    } finally {
      setBusy(false);
    }
  };

  // Styling Tokens matching SINDEAN Warm Parchment / Charcoal Identity
  const cardBg = darkMode
    ? "bg-[#1E1A17] border-[#332C26]"
    : "bg-white border-[#E3D9CB]";
  const subtleBg = darkMode
    ? "bg-[#26211D] border-[#3A322B]"
    : "bg-[#F2EDE6] border-[#E3D9CB]";
  const inputBg = darkMode
    ? "border-[#3A322B] bg-[#14110F] text-[#F5EFE6]"
    : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  const { kpis, actingPermissions } = workspace;

  const distributorsList = useMemo(
    () =>
      workspace.commercialAccounts.filter((a) => a.accountType === "DISTRIBUTOR"),
    [workspace.commercialAccounts]
  );
  const customersList = useMemo(
    () =>
      workspace.commercialAccounts.filter((a) => a.accountType === "CUSTOMER"),
    [workspace.commercialAccounts]
  );

  // 7 Interactive Derived KPI Cards (Section 5)
  const kpiCards: Array<{
    id: string;
    labelAr: string;
    value: number;
    subAr: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: SindeanKpiTone;
    accent: string;
    onClick: () => void;
  }> = [
    {
      id: "total",
      labelAr: "إجمالي المستخدمين",
      value: kpis.totalUsers,
      subAr: `${kpis.activeAdminsCount} مدير نشط`,
      icon: Users,
      tone: "neutral",
      accent: "text-[#0E6B4E] dark:text-emerald-400",
      onClick: () => {
        clearAllFilters();
        setActiveTab("users");
      },
    },
    {
      id: "active",
      labelAr: "المستخدمون النشطون",
      value: kpis.activeUsers,
      subAr: "لا يشمل المعطلين",
      icon: UserCheck,
      tone: "emerald",
      accent: "text-emerald-700 dark:text-emerald-400",
      onClick: () => {
        clearAllFilters();
        setStatusFilter("active");
        setActiveTab("users");
      },
    },
    {
      id: "disabled",
      labelAr: "المستخدمون المعطلون",
      value: kpis.disabledUsers,
      subAr: "محفوظو التاريخ",
      icon: Power,
      tone: "danger",
      accent: "text-rose-700 dark:text-rose-400",
      onClick: () => {
        clearAllFilters();
        setStatusFilter("disabled");
        setActiveTab("users");
      },
    },
    {
      id: "pending",
      labelAr: "بانتظار التفعيل",
      value: kpis.pendingActivationUsers,
      subAr: "تغيير كلمة المرور",
      icon: KeyRound,
      tone: "warning",
      accent: "text-amber-700 dark:text-amber-300",
      onClick: () => {
        clearAllFilters();
        setStatusFilter("pending_activation");
        setActiveTab("users");
      },
    },
    {
      id: "workers",
      labelAr: "عمال المحطات",
      value: kpis.stationWorkersAssigned,
      subAr: `عبر ${kpis.canonicalStationsCount} محطات إنتاج`,
      icon: Factory,
      tone: "bronze",
      accent: "text-orange-700 dark:text-orange-300",
      onClick: () => {
        clearAllFilters();
        setRoleFilter("station_worker");
        setActiveTab("users");
      },
    },
    {
      id: "external",
      labelAr: "العملاء والموزعون",
      value: kpis.externalAccountsUsers,
      subAr: `${kpis.distributorsUsers} موزع · ${kpis.customersUsers} عميل`,
      icon: Building2,
      tone: "bronze",
      accent: "text-[#B87A3D] dark:text-amber-300",
      onClick: () => {
        clearAllFilters();
        setAccountTypeFilter("EXTERNAL");
        setActiveTab("users");
      },
    },
    {
      id: "sessions",
      labelAr: "لديهم جلسات نشطة",
      value: kpis.usersWithActiveSessions,
      subAr: `${kpis.totalActiveSessions} جلسة تجريبية`,
      icon: Laptop,
      tone: "purple",
      accent: "text-indigo-700 dark:text-indigo-300",
      onClick: () => {
        clearAllFilters();
        setActiveSessionsOnly(true);
        setActiveTab("users");
      },
    },
  ];

  return (
    <SindeanAppShell
      activeNavId="users"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[
        { label: "الإدارة والأمن" },
        { label: "المستخدمون والأدوار" },
      ]}
      headerSubtitle={
        <>
          توقيت الرياض:{" "}
          <span dir="ltr" className="font-mono font-semibold">
            {formatRiyadhClock(nowMs).timeAr} KSA
          </span>
        </>
      }
      viewerName={workspace.actingUserName}
      roleSwitcher={{
        value: actingRole,
        disabled: busy,
        ariaLabel: "تبديل الدور المعاين لاختبار الصلاحيات",
        onChange: (next) => reloadWorkspace(next as IamRoleKey),
        options: IAM_ROLE_ORDER.map((rKey) => ({
          value: rKey,
          labelAr: IAM_ROLES[rKey].nameAr,
          shortLabelAr: IAM_ROLES[rKey].nameAr,
          actorName:
            rKey === actingRole ? workspace.actingUserName : undefined,
        })),
      }}
      notifications={{
        localTitleAr: "تنبيهات الهوية",
        scopeRole: actingRole,
        localBadgeCount: kpis.pendingActivationUsers,
        localAlerts: [
          {
            id: "iam-pending",
            titleAr: `حسابات بانتظار التفعيل: ${kpis.pendingActivationUsers}`,
            severity: kpis.pendingActivationUsers > 0 ? "warning" : "info",
          },
          {
            id: "iam-last-admin",
            titleAr:
              kpis.activeAdminsCount === 1
                ? "حماية آخر مدير نشطة (مدير واحد فقط)"
                : `المديرون النشطون: ${kpis.activeAdminsCount}`,
            severity: kpis.activeAdminsCount === 1 ? "warning" : "success",
          },
        ],
      }}
    >
      {/* Main Workspace Container */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 px-3 py-5 sm:px-5 lg:px-6">
            {/* Page Header & Primary Actions (Unified SindeanPageHeader) */}
            <SindeanPageHeader
              eyebrow={
                <>
                  <SindeanStatusBadge tone="emerald" mono>
                    18-IAM
                  </SindeanStatusBadge>
                  <SindeanStatusBadge
                    tone="emerald"
                    icon={<Lock className="h-3 w-3" />}
                  >
                    إدارة مركزية — دون تسجيل ذاتي
                  </SindeanStatusBadge>
                </>
              }
              title="المستخدمون والأدوار"
              description="إدارة الحسابات والصلاحيات والارتباطات التشغيلية والتجارية داخل مصنع سنديان."
              notice="«المستخدم المناسب، بالدور المناسب، وللبيانات المناسبة، دون صلاحيات زائدة.»"
              actions={
                <>
                  {actingPermissions.canManageUsers && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setUserFormModal({ open: true, mode: "create", user: null })
                      }
                      className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#0E6B4E] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#0B563F] disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>مستخدم جديد</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveTab("matrix")}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                  >
                    <Shield className="h-4 w-4 text-[#0E6B4E]" />
                    <span>استعراض الأدوار</span>
                  </button>

                  {actingPermissions.canViewAudit && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("audit_sessions")}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <History className="h-4 w-4 text-[#B87A3D]" />
                      <span>سجل التغييرات</span>
                    </button>
                  )}

                  {actingPermissions.canExportData && (
                    <button
                      type="button"
                      onClick={() => setIoOpen(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 text-xs font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                    >
                      <FileJson className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span>استيراد / تصدير JSON</span>
                    </button>
                  )}

                  {actingPermissions.canManageUsers && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction({ action: "RESET_DEMO_DATA", role: actingRole })
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-bold text-[#171412] transition hover:border-amber-500 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100 cursor-pointer"
                      title="استعادة البيانات التجريبية مع الحفاظ على الحسابات المنشأة يدوياً"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>استيراد بيانات تجريبية</span>
                    </button>
                  )}
                </>
              }
            />

            {/* Security Architecture & Server RBAC Disclosure Bar */}
            <section
              className={`rounded-2xl border p-3.5 text-xs flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between ${
                actingPermissions.canManageUsers
                  ? subtleBg
                  : "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
              }`}
            >
              <div className="flex items-start gap-2.5">
                {actingPermissions.canManageUsers ? (
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#0E6B4E] dark:text-emerald-400" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
                )}
                <p className="leading-relaxed">
                  <strong>
                    {actingPermissions.canManageUsers
                      ? "ضوابط الأمان والشفافية: "
                      : `تنبيه صلاحية الخادم (${workspace.actingRoleNameAr}): `}
                  </strong>
                  {actingPermissions.canManageUsers
                    ? workspace.securityNoticeAr
                    : actingPermissions.scopeNoticeAr}
                </p>
              </div>
            </section>

            {/* 7 Interactive Derived KPI Cards (Unified SindeanKpiCard) */}
            {actingPermissions.canViewUsers && (
              <section
                aria-label="المؤشرات العلوية لإدارة المستخدمين"
                className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7"
              >
                {kpiCards.map((k) => {
                  const Icon = k.icon;
                  return (
                    <SindeanKpiCard
                      key={k.id}
                      compact
                      label={k.labelAr}
                      value={k.value}
                      sublabel={k.subAr}
                      tone={k.tone}
                      icon={<Icon className={`h-4 w-4 ${k.accent}`} />}
                      onClick={k.onClick}
                    />
                  );
                })}
              </section>
            )}

            {/* 3 Main Tabs (Unified Single-Row SindeanTabsBar) */}
            <SindeanTabsBar
              ariaLabel="أقسام مركز المستخدمين والأدوار"
              activeKey={activeTab}
              onChange={setActiveTab}
              items={IAM_WORKSPACE_TABS.map((t) => {
                const locked =
                  (t.key === "users" && !actingPermissions.canViewUsers) ||
                  (t.key === "audit_sessions" && !actingPermissions.canViewAudit);
                return {
                  key: t.key,
                  label: t.labelAr,
                  icon: locked ? (
                    <Lock className="h-3.5 w-3.5 opacity-75" />
                  ) : undefined,
                };
              })}
            />

            {/* ============================================================== */}
            {/* TAB 1: USER DIRECTORY                                          */}
            {/* ============================================================== */}
            {activeTab === "users" && (
              <>
                {!actingPermissions.canViewUsers ? (
                  <div
                    data-testid="server-rbac-restricted-panel"
                    className={`rounded-2xl border p-8 text-center space-y-3 ${cardBg}`}
                  >
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-700 dark:text-rose-300">
                      <Lock className="h-6 w-6" />
                    </div>
                    <h2 className="font-display text-lg font-bold">
                      تم حجب دليل المستخدمين من الخادم لدور «{workspace.actingRoleNameAr}»
                    </h2>
                    <p className={`mx-auto max-w-xl text-xs leading-relaxed ${mutedText}`}>
                      {actingPermissions.scopeNoticeAr} — يمكنك الانتقال إلى تبويب «مصفوفة الصلاحيات» للاطلاع على حدود كل دور ونطاق بياناته في مصنع سنديان.
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setActiveTab("matrix")}
                        className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
                      >
                        عرض مصفوفة الصلاحيات
                      </button>
                      <button
                        type="button"
                        onClick={() => reloadWorkspace("factory_manager")}
                        className="rounded-xl border border-inherit px-4 py-2 text-xs font-bold"
                      >
                        العودة إلى دور مدير المصنع
                      </button>
                    </div>
                  </div>
                ) : (
                  <section className="space-y-4">
                    {/* Search, Multi-Filters & Sort Toolbar */}
                    <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
                      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="relative flex-1 max-w-xl">
                          <Search
                            className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedText}`}
                          />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="بحث بالاسم، رقم الجوال، معرف الحساب، الدور، المحطة، أو الجهة التجارية..."
                            className={`w-full rounded-xl border py-2.5 pr-9 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none ${inputBg}`}
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label="فرز جدول المستخدمين"
                            value={sortBy}
                            onChange={(e) =>
                              setSortBy(
                                e.target.value as
                                  | "name"
                                  | "createdAt"
                                  | "lastLoginAt"
                                  | "role"
                                  | "status"
                              )
                            }
                            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
                          >
                            <option value="name">فرز: الاسم</option>
                            <option value="createdAt">فرز: تاريخ الإنشاء (الأحدث)</option>
                            <option value="lastLoginAt">فرز: آخر دخول</option>
                            <option value="role">فرز: الدور الوظيفي</option>
                            <option value="status">فرز: الحالة</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => setMaskMobiles((p) => !p)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${subtleBg}`}
                            title="تبديل إظهار أو إخفاء أرقام الجوال للخصوصية"
                          >
                            {maskMobiles ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                            <span>{maskMobiles ? "إظهار الجوال" : "إخفاء الجوال"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setFiltersExpanded((p) => !p)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${subtleBg}`}
                          >
                            <Filter className="h-3.5 w-3.5" />
                            <span>الفلاتر</span>
                          </button>
                        </div>
                      </div>

                      {filtersExpanded && (
                        <div className="grid grid-cols-1 gap-2.5 border-t border-inherit pt-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
                          <select
                            aria-label="تصفية حسب الدور"
                            value={roleFilter}
                            onChange={(e) =>
                              setRoleFilter(e.target.value as IamRoleKey | "ALL")
                            }
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">جميع الأدوار (10)</option>
                            {IAM_ROLE_ORDER.map((rKey) => (
                              <option key={rKey} value={rKey}>
                                {IAM_ROLES[rKey].nameAr}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="تصفية حسب الحالة"
                            value={statusFilter}
                            onChange={(e) =>
                              setStatusFilter(
                                e.target.value as IamUserStatus | "ALL"
                              )
                            }
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">جميع الحالات</option>
                            <option value="active">نشط</option>
                            <option value="pending_activation">بانتظار التفعيل</option>
                            <option value="disabled">معطل</option>
                          </select>

                          <select
                            aria-label="تصفية حسب نوع المستخدم"
                            value={accountTypeFilter}
                            onChange={(e) =>
                              setAccountTypeFilter(
                                e.target.value as IamAccountType | "ALL"
                              )
                            }
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">داخلي وخارجي</option>
                            <option value="INTERNAL">مستخدم داخلي</option>
                            <option value="EXTERNAL">مستخدم خارجي</option>
                          </select>

                          <select
                            aria-label="تصفية حسب المحطة"
                            value={stationFilter}
                            onChange={(e) => setStationFilter(e.target.value)}
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">جميع المحطات (5)</option>
                            {workspace.stations.map((st) => (
                              <option key={st.stationId} value={st.stationCode}>
                                {st.sequence}. {st.stationNameAr}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="تصفية حسب الموزع"
                            value={distributorFilter}
                            onChange={(e) => setDistributorFilter(e.target.value)}
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">جميع الموزعين</option>
                            {distributorsList.map((d) => (
                              <option key={d.accountId} value={d.accountId}>
                                {d.displayName}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="تصفية حسب العميل"
                            value={customerFilter}
                            onChange={(e) => setCustomerFilter(e.target.value)}
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">جميع العملاء</option>
                            {customersList.map((c) => (
                              <option key={c.accountId} value={c.accountId}>
                                {c.displayName}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="تصفية حسب آخر دخول"
                            value={lastLoginFilter}
                            onChange={(e) =>
                              setLastLoginFilter(
                                e.target.value as
                                  | "ALL"
                                  | "TODAY"
                                  | "NEVER"
                                  | "OLDER_7D"
                              )
                            }
                            className={`rounded-xl border px-2.5 py-2 text-xs ${inputBg}`}
                          >
                            <option value="ALL">آخر دخول: الكل</option>
                            <option value="TODAY">خلال آخر 24 ساعة</option>
                            <option value="NEVER">لم يسجل دخولاً بعد</option>
                            <option value="OLDER_7D">أكثر من 7 أيام</option>
                          </select>

                          <label className="flex items-center gap-2 rounded-xl border border-inherit px-3 py-2 text-xs cursor-pointer sm:col-span-1 xl:col-span-2">
                            <input
                              type="checkbox"
                              checked={activeSessionsOnly}
                              onChange={(e) =>
                                setActiveSessionsOnly(e.target.checked)
                              }
                              className="h-4 w-4 accent-[#0E6B4E]"
                            />
                            <span>لديه جلسات تجريبية نشطة فقط</span>
                          </label>

                          <label className="flex items-center gap-2 rounded-xl border border-inherit px-3 py-2 text-xs cursor-pointer sm:col-span-1 xl:col-span-3">
                            <input
                              type="checkbox"
                              checked={needsActivationOnly}
                              onChange={(e) =>
                                setNeedsActivationOnly(e.target.checked)
                              }
                              className="h-4 w-4 accent-[#0E6B4E]"
                            />
                            <span>يحتاج إلى تفعيل أو تغيير كلمة المرور</span>
                          </label>
                        </div>
                      )}

                      {/* Active Filter Chips & Result Count */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`font-semibold ${mutedText}`}>
                            النتائج:{" "}
                            <strong
                              className="font-mono text-[#0E6B4E] dark:text-emerald-400"
                              dir="ltr"
                            >
                              {filteredUsers.length}
                            </strong>{" "}
                            من{" "}
                            <span className="font-mono" dir="ltr">
                              {workspace.users.length}
                            </span>
                          </span>
                          {activeFilterChips.map((chip) => (
                            <span
                              key={chip.key}
                              className="inline-flex items-center gap-1 rounded-full bg-[#0E6B4E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0E6B4E] dark:text-emerald-300"
                            >
                              <span>{chip.label}</span>
                              <button
                                type="button"
                                onClick={chip.clear}
                                aria-label={`إزالة فلتر ${chip.label}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                        {activeFilterChips.length > 0 && (
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="text-[11px] font-bold text-rose-700 hover:underline dark:text-rose-400"
                          >
                            مسح جميع الفلاتر
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Desktop & Tablet User Directory Table (Unified SindeanDataTableFrame) */}
                    <SindeanDataTableFrame
                      className="hidden md:block"
                      title="دليل المستخدمين والصلاحيات"
                      badge={
                        <SindeanStatusBadge tone="neutral" mono>
                          {filteredUsers.length} / {workspace.users.length}
                        </SindeanStatusBadge>
                      }
                    >
                        <table className="w-full min-w-[980px] text-right text-xs">
                          <thead
                            className={
                              darkMode
                                ? "bg-[#191512] border-b border-[#332C26] text-[#B6ABA0]"
                                : "bg-[#F2EDE6] border-b border-[#E3D9CB] text-[#5C534B]"
                            }
                          >
                            <tr>
                              <th className="py-3 px-3.5 font-bold">المستخدم</th>
                              <th className="py-3 px-3 font-bold">الجوال</th>
                              <th className="py-3 px-3 font-bold">الدور</th>
                              <th className="py-3 px-3 font-bold">المحطة</th>
                              <th className="py-3 px-3 font-bold">الحساب المرتبط</th>
                              <th className="py-3 px-3 font-bold">الحالة</th>
                              <th className="py-3 px-3 font-bold">آخر دخول</th>
                              <th className="py-3 px-3.5 font-bold text-left">
                                الإجراءات
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredUsers.length === 0 ? (
                              <tr>
                                <td
                                  colSpan={8}
                                  className={`py-10 text-center text-xs ${mutedText}`}
                                >
                                  لا يوجد مستخدمون مطابقون لمعايير البحث والتصفية.
                                </td>
                              </tr>
                            ) : (
                              filteredUsers.map((u) => {
                                const rMeta = IAM_ROLES[u.roleId];
                                const stMeta = IAM_USER_STATUS_META[u.status];
                                const linkedAccountLabel =
                                  u.linkedDistributorNameAr ??
                                  u.linkedCustomerNameAr ??
                                  null;
                                const linkedAccountCode =
                                  u.linkedDistributorId ??
                                  u.linkedCustomerId ??
                                  null;

                                return (
                                  <tr
                                    key={u.userId}
                                    className={`border-b last:border-b-0 transition ${
                                      darkMode
                                        ? "border-[#2A241F] hover:bg-[#241F1B]"
                                        : "border-[#F1EAE0] hover:bg-[#FAF7F2]"
                                    }`}
                                  >
                                    {/* 1. User */}
                                    <td className="py-3 px-3.5">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedUserId(u.userId)}
                                        className="flex items-center gap-2.5 text-right group"
                                      >
                                        <div
                                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold text-white ${
                                            u.status === "disabled"
                                              ? "bg-stone-500"
                                              : u.accountType === "EXTERNAL"
                                                ? "bg-[#B87A3D]"
                                                : "bg-[#0E6B4E]"
                                          }`}
                                        >
                                          {getUserInitials(u.fullName)}
                                        </div>
                                        <div>
                                          <div className="font-bold group-hover:text-[#0E6B4E] group-hover:underline">
                                            {u.fullName}
                                          </div>
                                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                                            <span
                                              className={`font-mono ${mutedText}`}
                                              dir="ltr"
                                            >
                                              {u.userId}
                                            </span>
                                            {u.isProtectedLastAdmin && (
                                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-bold text-emerald-800 dark:text-emerald-300">
                                                آخر مدير
                                              </span>
                                            )}
                                            {u.activeSessionsCount > 0 && (
                                              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-indigo-800 dark:text-indigo-300" dir="ltr">
                                                {u.activeSessionsCount} ses
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </button>
                                    </td>

                                    {/* 2. Mobile */}
                                    <td className="py-3 px-3">
                                      <span
                                        className="font-mono text-[11px] font-semibold"
                                        dir="ltr"
                                      >
                                        {maskMobiles ? u.maskedMobile : u.mobile}
                                      </span>
                                    </td>

                                    {/* 3. Role */}
                                    <td className="py-3 px-3">
                                      <span
                                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                          darkMode
                                            ? rMeta.darkBadgeClass
                                            : rMeta.badgeClass
                                        }`}
                                      >
                                        {u.roleNameAr}
                                      </span>
                                      <div className={`mt-0.5 text-[10px] ${mutedText}`}>
                                        {u.accountType === "EXTERNAL"
                                          ? "خارجي"
                                          : "داخلي"}
                                      </div>
                                    </td>

                                    {/* 4. Station (station_worker only, else لا ينطبق) */}
                                    <td className="py-3 px-3">
                                      {u.roleId === "station_worker" &&
                                      u.assignedStationNameAr ? (
                                        <div>
                                          <span className="inline-flex items-center gap-1 font-bold text-orange-800 dark:text-orange-300">
                                            <Factory className="h-3.5 w-3.5" />
                                            {u.assignedStationNameAr}
                                          </span>
                                          <div
                                            className={`font-mono text-[10px] ${mutedText}`}
                                            dir="ltr"
                                          >
                                            {u.assignedStationCode}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className={`text-[11px] ${mutedText}`}>
                                          لا ينطبق
                                        </span>
                                      )}
                                    </td>

                                    {/* 5. Linked Commercial Account */}
                                    <td className="py-3 px-3">
                                      {linkedAccountLabel ? (
                                        <div>
                                          <div className="font-semibold">
                                            {linkedAccountLabel}
                                          </div>
                                          <div
                                            className={`font-mono text-[10px] ${mutedText}`}
                                            dir="ltr"
                                          >
                                            {linkedAccountCode}
                                          </div>
                                        </div>
                                      ) : u.salesScopeId ? (
                                        <div>
                                          <span className="font-semibold">نطاق المندوب</span>
                                          <div
                                            className={`font-mono text-[10px] ${mutedText}`}
                                            dir="ltr"
                                          >
                                            {u.salesScopeId}
                                          </div>
                                        </div>
                                      ) : (
                                        <span className={`text-[11px] ${mutedText}`}>
                                          لا ينطبق
                                        </span>
                                      )}
                                    </td>

                                    {/* 6. Status */}
                                    <td className="py-3 px-3">
                                      <span
                                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                          darkMode
                                            ? stMeta.darkBadgeClass
                                            : stMeta.badgeClass
                                        }`}
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`}
                                        />
                                        {stMeta.labelAr}
                                      </span>
                                      {u.mustChangePassword &&
                                        u.status !== "disabled" && (
                                          <div className="mt-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                            يتطلب تغيير كلمة المرور
                                          </div>
                                        )}
                                    </td>

                                    {/* 7. Last Login */}
                                    <td className="py-3 px-3">
                                      <span
                                        className={
                                          u.lastLoginAt
                                            ? "font-medium"
                                            : `italic ${mutedText}`
                                        }
                                      >
                                        {formatRiyadhLastLogin(u.lastLoginAt, nowMs)}
                                      </span>
                                    </td>

                                    {/* 8. Actions */}
                                    <td className="py-3 px-3.5 text-left">
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedUserId(u.userId)}
                                          className="rounded-lg border border-inherit px-2 py-1 text-[11px] font-bold hover:border-[#0E6B4E]"
                                          title="عرض التفاصيل والجلسات"
                                        >
                                          عرض
                                        </button>
                                        {actingPermissions.canManageUsers && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setUserFormModal({
                                                  open: true,
                                                  mode: "edit",
                                                  user: u,
                                                })
                                              }
                                              className="rounded-lg border border-inherit p-1.5 hover:border-[#0E6B4E]"
                                              title="تعديل وتغيير الدور"
                                              aria-label={`تعديل ${u.fullName}`}
                                            >
                                              <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={u.status === "disabled"}
                                              onClick={() => setResetTarget(u)}
                                              className="rounded-lg border border-inherit p-1.5 hover:border-amber-500 disabled:opacity-35"
                                              title="إعادة تعيين كلمة المرور"
                                              aria-label={`إعادة تعيين كلمة مرور ${u.fullName}`}
                                            >
                                              <KeyRound className="h-3.5 w-3.5 text-amber-700 dark:text-amber-300" />
                                            </button>
                                            {u.status === "disabled" ? (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setReactivateTarget(u)
                                                }
                                                className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200"
                                              >
                                                تفعيل
                                              </button>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() => setDisableTarget(u)}
                                                className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                                              >
                                                تعطيل
                                              </button>
                                            )}
                                          </>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                    </SindeanDataTableFrame>

                    {/* Mobile (390px) Stacked User Cards (0px horizontal overflow!) */}
                    <div className="space-y-3 md:hidden">
                      {filteredUsers.map((u) => {
                        const rMeta = IAM_ROLES[u.roleId];
                        const stMeta = IAM_USER_STATUS_META[u.status];
                        const linked =
                          u.assignedStationNameAr
                            ? `محطة: ${u.assignedStationNameAr}`
                            : u.linkedDistributorNameAr ??
                              u.linkedCustomerNameAr ??
                              "لا ينطبق";
                        return (
                          <div
                            key={u.userId}
                            className={`rounded-2xl border p-3.5 space-y-2.5 ${cardBg}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedUserId(u.userId)}
                                className="flex items-center gap-2.5 text-right"
                              >
                                <div
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold text-white ${
                                    u.status === "disabled"
                                      ? "bg-stone-500"
                                      : u.accountType === "EXTERNAL"
                                        ? "bg-[#B87A3D]"
                                        : "bg-[#0E6B4E]"
                                  }`}
                                >
                                  {getUserInitials(u.fullName)}
                                </div>
                                <div>
                                  <div className="text-sm font-bold">
                                    {u.fullName}
                                  </div>
                                  <div
                                    className={`font-mono text-[11px] ${mutedText}`}
                                    dir="ltr"
                                  >
                                    {maskMobiles ? u.maskedMobile : u.mobile}
                                  </div>
                                </div>
                              </button>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                  darkMode
                                    ? stMeta.darkBadgeClass
                                    : stMeta.badgeClass
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`}
                                />
                                {stMeta.labelAr}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span
                                className={`rounded-full border px-2 py-0.5 font-bold ${
                                  darkMode
                                    ? rMeta.darkBadgeClass
                                    : rMeta.badgeClass
                                }`}
                              >
                                {u.roleNameAr}
                              </span>
                              <span className={mutedText}>· {linked}</span>
                            </div>

                            <div className={`text-[11px] ${mutedText}`}>
                              آخر دخول: {formatRiyadhLastLogin(u.lastLoginAt, nowMs)}
                            </div>

                            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-inherit">
                              <button
                                type="button"
                                onClick={() => setSelectedUserId(u.userId)}
                                className="flex-1 rounded-xl bg-[#0E6B4E] py-1.5 text-xs font-bold text-white"
                              >
                                عرض التفاصيل
                              </button>
                              {actingPermissions.canManageUsers && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUserFormModal({
                                      open: true,
                                      mode: "edit",
                                      user: u,
                                    })
                                  }
                                  className="rounded-xl border border-inherit px-3 py-1.5 text-xs font-bold"
                                >
                                  تعديل
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </>
            )}

            {/* ============================================================== */}
            {/* TAB 2: READ-ONLY PERMISSION MATRIX                             */}
            {/* ============================================================== */}
            {activeTab === "matrix" && (
              <PermissionMatrixPanel
                darkMode={darkMode}
                initialFocusRole={matrixFocusRole}
              />
            )}

            {/* ============================================================== */}
            {/* TAB 3: AUDIT TRAIL & SESSIONS OVERVIEW                         */}
            {/* ============================================================== */}
            {activeTab === "audit_sessions" && (
              <>
                {!actingPermissions.canViewAudit ? (
                  <div className={`rounded-2xl border p-8 text-center space-y-3 ${cardBg}`}>
                    <Lock className="mx-auto h-8 w-8 text-rose-600" />
                    <h2 className="font-display text-base font-bold">
                      سجل التدقيق والجلسات مقيد بمدير المصنع
                    </h2>
                    <p className={`text-xs ${mutedText}`}>
                      تم حجب سجل التدقيق الإداري وجلسات الموظفين من الخادم لدور «{workspace.actingRoleNameAr}».
                    </p>
                  </div>
                ) : (
                  <AuditAndSessionsPanel
                    users={workspace.users}
                    sessions={workspace.sessions}
                    auditEvents={workspace.auditEvents}
                    stations={workspace.stations}
                    permissions={actingPermissions}
                    nowMs={nowMs}
                    darkMode={darkMode}
                    busy={busy}
                    onSelectUser={(uid) => setSelectedUserId(uid)}
                    onRevokeSingleSession={handleRevokeSingleSession}
                    onRevokeAllSessions={(u) => setRevokeAllTarget(u)}
                  />
                )}
              </>
            )}
          </main>

      {/* User Details Drawer */}
      <UserDetailsDrawer
        user={selectedUser}
        auditEvents={workspace.auditEvents}
        historicalRecords={workspace.historicalRecords}
        permissions={actingPermissions}
        nowMs={nowMs}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setSelectedUserId(null)}
        onEdit={(u) =>
          setUserFormModal({ open: true, mode: "edit", user: u })
        }
        onResetPassword={(u) => setResetTarget(u)}
        onSimulateActivation={handleSimulateActivation}
        onDisable={(u) => setDisableTarget(u)}
        onReactivate={(u) => setReactivateTarget(u)}
        onRevokeSingleSession={handleRevokeSingleSession}
        onRevokeAllSessions={(u) => setRevokeAllTarget(u)}
        onInspectRolePermissions={(rId) => {
          setSelectedUserId(null);
          setMatrixFocusRole(rId);
          setActiveTab("matrix");
        }}
      />

      {/* Create / Edit User Modal */}
      <CreateEditUserModal
        open={userFormModal.open}
        mode={userFormModal.mode}
        user={userFormModal.user}
        allUsers={workspace.users}
        actingUserId={workspace.actingUserId}
        stations={workspace.stations}
        commercialAccounts={workspace.commercialAccounts}
        darkMode={darkMode}
        busy={busy}
        onClose={() =>
          setUserFormModal({ open: false, mode: "create", user: null })
        }
        onSubmit={handleCreateOrEditSubmit}
      />

      {/* One-Time Temporary Password Modal (wipes string on close!) */}
      <OneTimeTempPasswordModal
        open={tempCredModal.open}
        titleAr={tempCredModal.titleAr}
        tempPassword={tempCredModal.tempPassword}
        warningAr={tempCredModal.warningAr}
        darkMode={darkMode}
        onCloseAndClear={() =>
          setTempCredModal({
            open: false,
            titleAr: "",
            tempPassword: null,
            warningAr: "",
          })
        }
      />

      {/* Sensitive Confirmation Modals */}
      <ResetPasswordConfirmModal
        user={resetTarget}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setResetTarget(null)}
        onConfirm={handleResetPasswordConfirm}
      />

      <DisableUserModal
        user={disableTarget}
        allUsers={workspace.users}
        actingUserId={workspace.actingUserId}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setDisableTarget(null)}
        onConfirm={handleDisableConfirm}
      />

      <ReactivateUserModal
        user={reactivateTarget}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setReactivateTarget(null)}
        onConfirm={handleReactivateConfirm}
      />

      <RevokeAllSessionsModal
        user={revokeAllTarget}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setRevokeAllTarget(null)}
        onConfirm={handleRevokeAllConfirm}
      />

      {/* JSON Import / Export Modal */}
      <UsersImportExportModal
        open={ioOpen}
        darkMode={darkMode}
        busy={busy}
        onClose={() => setIoOpen(false)}
        onExport={handleExport}
        onImport={handleImport}
      />

      {/* Fixed Bottom-Left Toast Stack (ZERO Layout Shift per Rule 2!) */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-bold shadow-lg ${
                t.kind === "success"
                  ? "border-emerald-400 bg-emerald-950 text-emerald-50"
                  : "border-rose-400 bg-rose-950 text-rose-50"
              }`}
            >
              {t.kind === "success" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      )}
    </SindeanAppShell>
  );
}
