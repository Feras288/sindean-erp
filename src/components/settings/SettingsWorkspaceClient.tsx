"use client";

import React, { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArchiveRestore,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Factory,
  FileJson,
  Link2,
  Lock,
  Radio,
  Save,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { SindeanAppShell } from "@/components/shell/SindeanAppShell";
import { useSyncedDarkMode } from "@/components/shell/useSindeanShellState";
import {
  SindeanFormField,
  SindeanPageHeader,
  SindeanStatusBadge,
  SindeanTabsBar,
} from "@/components/ui";
import {
  SETTINGS_GOVERNANCE_NOTICE_AR,
  SETTINGS_ROLE_PERMISSIONS,
} from "@/domain/settings/config";
import { formatRiyadhSettingsDateTime } from "@/domain/settings/engine";
import {
  SETTINGS_SCHEMA_VERSION,
  type FactoryIdentitySettingsDto,
  type SettingsImportValidationReport,
  type SettingsRoleKey,
  type SettingsSnapshotPayload,
  type SettingsTabKey,
  type SettingsWorkspaceResponse,
} from "@/domain/settings/types";
import type { SettingsActionResult } from "@/lib/db/settings-service";
import {
  CalendarSettingsPanel,
  FinanceInventoryPanel,
  OperationsSlaPanel,
  PrintBackupAuditPanel,
  SettingsJsonModal,
  TrackingCommsPanel,
} from "./SettingsPanels";

interface SettingsWorkspaceClientProps {
  initialWorkspace: SettingsWorkspaceResponse;
  initialTab?: SettingsTabKey;
}

interface ToastItem {
  id: number;
  kind: "success" | "warn" | "error";
  text: string;
}

export function SettingsWorkspaceClient({
  initialWorkspace,
  initialTab = "identity",
}: SettingsWorkspaceClientProps) {
  const [workspace, setWorkspace] =
    useState<SettingsWorkspaceResponse>(initialWorkspace);
  const [role, setRole] = useState<SettingsRoleKey>(initialWorkspace.role);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>(initialTab);
  const { darkMode, toggleDarkMode } = useSyncedDarkMode(false);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [jsonModalOpen, setJsonModalOpen] = useState(false);
  const [lastImportReport, setLastImportReport] =
    useState<SettingsImportValidationReport | null>(null);

  // Tab 1: Identity form local state
  const [identityDraft, setIdentityDraft] = useState<FactoryIdentitySettingsDto | null>(
    initialWorkspace.identity
  );
  const [syncNameToTracking, setSyncNameToTracking] = useState(true);
  const [identityReason, setIdentityReason] = useState("");

  const pushToast = useCallback((kind: ToastItem["kind"], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const handleSwitchRole = async (nextRole: SettingsRoleKey) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/settings?role=${encodeURIComponent(nextRole)}`);
      const data = (await res.json()) as SettingsWorkspaceResponse;
      if (!res.ok) throw new Error("تعذر تبديل الدور.");
      setRole(nextRole);
      setWorkspace(data);
      setIdentityDraft(data.identity);
      pushToast(
        "success",
        `تم تبديل العرض إلى دور «${SETTINGS_ROLE_PERMISSIONS[nextRole].titleAr}».`
      );
    } catch {
      pushToast("error", "تعذر تحميل إعدادات الدور المختار.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (
    body: Record<string, unknown>
  ): Promise<SettingsActionResult | null> => {
    setBusy(true);
    try {
      const res = await fetch("/api/settings/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, role }),
      });
      const data = (await res.json()) as SettingsActionResult & { error?: string };
      if (!res.ok) {
        pushToast("error", data.error ?? "تعذر حفظ الإعدادات.");
        return null;
      }
      if (data.workspace) {
        setWorkspace(data.workspace);
        if (data.workspace.identity) setIdentityDraft(data.workspace.identity);
      }
      if (data.messageAr) {
        pushToast(data.ok ? "success" : "warn", data.messageAr);
      }
      if (data.warnings && data.warnings.length > 0) {
        pushToast("warn", data.warnings[0]!);
      }
      return data;
    } catch {
      pushToast("error", "تعذر الاتصال بخادم الإعدادات.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const currentLivePayload = useMemo<SettingsSnapshotPayload | null>(() => {
    if (
      !workspace.identity ||
      !workspace.calendar ||
      !workspace.printSettings ||
      !workspace.operationalSla ||
      !workspace.productionBoard ||
      !workspace.delayCenter ||
      !workspace.inventory ||
      !workspace.finance ||
      !workspace.publicTracking
    ) {
      return null;
    }
    return {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      identity: workspace.identity,
      calendar: workspace.calendar,
      printSettings: workspace.printSettings,
      operationalSla: workspace.operationalSla,
      productionBoard: {
        staleThresholdHours: workspace.productionBoard.staleThresholdHours,
        referenceDurations: workspace.productionBoard.referenceDurations,
        stationCapacities: workspace.productionBoard.stationCapacities,
      },
      delayCenter: {
        staleThresholdHours: workspace.delayCenter.staleThresholdHours,
        alertCooldownMinutes: workspace.delayCenter.alertCooldownMinutes,
        shiftPolicyMode: workspace.delayCenter.shiftPolicyMode,
        stationExpectedDurations: workspace.delayCenter.stationExpectedDurations,
      },
      inventory: {
        unavailableFilmDisplayMode: workspace.inventory.unavailableFilmDisplayMode,
        allowPartialAllocationOnShortage:
          workspace.inventory.allowPartialAllocationOnShortage,
        allowAdminNegativeAvailableOverride:
          workspace.inventory.allowAdminNegativeAvailableOverride,
      },
      finance: {
        requireFullPaymentBeforeDelivery:
          workspace.finance.requireFullPaymentBeforeDelivery,
        defaultDownPaymentPct: workspace.finance.defaultDownPaymentPct,
        reminderCooldownHours: workspace.finance.reminderCooldownHours,
        autoConfirmFactoryCash: workspace.finance.autoConfirmFactoryCash,
        demoModeNoExternalSend: workspace.finance.demoModeNoExternalSend,
      },
      publicTracking: {
        factoryDisplayNameAr: workspace.publicTracking.factoryDisplayNameAr,
        factorySubtitleAr: workspace.publicTracking.factorySubtitleAr,
        factoryWhatsAppNumber: workspace.publicTracking.factoryWhatsAppNumber,
        factoryWhatsAppMode: workspace.publicTracking.factoryWhatsAppMode,
        defaultTokenTtlDays: workspace.publicTracking.defaultTokenTtlDays,
        rateLimitMaxPerMinute: workspace.publicTracking.rateLimitMaxPerMinute,
        unifyInvalidAndExpiredErrors:
          workspace.publicTracking.unifyInvalidAndExpiredErrors,
      },
    };
  }, [workspace]);

  const handleExportJson = () => {
    if (!currentLivePayload) return;
    const bundle = {
      schemaVersion: SETTINGS_SCHEMA_VERSION,
      exportedAt: workspace.generatedAt,
      payload: currentLivePayload,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sindean-factory-settings-${workspace.generatedAt.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast("success", "تم تصدير حزمة إعدادات المصنع بصيغة JSON.");
  };

  const perms = workspace.actingPermissions;

  return (
    <SindeanAppShell
      activeNavId="settings"
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      breadcrumbs={[{ label: "إعدادات المصنع العامة" }]}
      roleSwitcher={{
        value: role,
        disabled: busy,
        ariaLabel: "تبديل دور المستخدم",
        onChange: (next) => handleSwitchRole(next as SettingsRoleKey),
        options: (
          Object.keys(SETTINGS_ROLE_PERMISSIONS) as SettingsRoleKey[]
        ).map((rk) => ({
          value: rk,
          labelAr: `${SETTINGS_ROLE_PERMISSIONS[rk].titleAr} — ${SETTINGS_ROLE_PERMISSIONS[rk].defaultActorName}`,
          shortLabelAr: SETTINGS_ROLE_PERMISSIONS[rk].titleAr,
          actorName: SETTINGS_ROLE_PERMISSIONS[rk].defaultActorName,
        })),
      }}
    >
      <main className="mx-auto w-full max-w-[1520px] flex-1 space-y-4 p-4 sm:p-6">
            {/* Screen Header */}
            <SindeanPageHeader
              title="إعدادات المصنع العامة والنظام"
              description="مركز التحكم الموحد لهوية مصنع سنديان (الرياض)، الورديات، عتبات التشغيل والمحطات، سياسات المالية والمخزون والتتبع، والنسخ الاحتياطي."
              notice={SETTINGS_GOVERNANCE_NOTICE_AR}
              badges={
                <SindeanStatusBadge tone="emerald">{perms.titleAr}</SindeanStatusBadge>
              }
              actions={
                perms.canViewSettings ? (
                  <>
                    {perms.canImportExport && (
                      <button
                        type="button"
                        onClick={() => setJsonModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800 cursor-pointer"
                      >
                        <FileJson className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        <span>استيراد/تصدير JSON</span>
                      </button>
                    )}
                    <Link
                      href="/audit"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-bold hover:border-[#B87A3D] dark:border-stone-700 dark:bg-stone-800"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-[#0E6B4E]" />
                      <span>سجل التدقيق</span>
                    </Link>
                  </>
                ) : undefined
              }
            />

            {/* Server-side RBAC Restricted View */}
            {!perms.canViewSettings || !workspace.identity ? (
              <section className="rounded-2xl border border-rose-300 bg-white p-8 text-center shadow-xs dark:border-rose-900 dark:bg-stone-900">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                  <Lock className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-lg font-extrabold text-[#171412] dark:text-white">
                  إعدادات المصنع العامة محجوبة عن دور «{perms.titleAr}»
                </h2>
                <p className="mx-auto mt-2 max-w-xl text-sm text-[#5C534B] dark:text-stone-300">
                  {perms.scopeSummaryAr}
                </p>
                <div className="mt-5 flex justify-center gap-2">
                  <Link
                    href={
                      role === "station_worker"
                        ? "/station"
                        : role === "customer"
                        ? "/track?t=DEMO-VALID-0042&demo=1"
                        : "/portal"
                    }
                    className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
                  >
                    العودة إلى شاشتك المصرح بها
                  </Link>
                </div>
              </section>
            ) : (
              <>
                {/* Live Cross-Screen Sync Bridges Overview */}
                <section aria-label="جسور المزامنة الحية مع شاشات المنصة">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-[#171412] dark:text-stone-200">
                      <Link2 className="h-4 w-4 text-[#0E6B4E]" />
                      <span>
                        جسور المزامنة الحية عبر قواعد بيانات المنصة (
                        {workspace.healthSummary.syncedBridgesCount}/
                        {workspace.healthSummary.totalBridgesCount} متزامنة)
                      </span>
                    </span>
                    <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
                      ضوابط الحوكمة النشطة: {workspace.healthSummary.activeGuardsCount}/5 · النسخ الاحتياطية:{" "}
                      {workspace.healthSummary.snapshotsCount}
                    </span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                    {workspace.bridgeCards.map((card) => (
                      <Link
                        key={card.screenCode}
                        href={card.href}
                        className="rounded-2xl border border-[#E3D9CB] bg-white p-3 transition hover:border-[#B87A3D] dark:border-stone-800 dark:bg-stone-900"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              card.status === "SYNCED"
                                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
                                : "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
                            }`}
                          >
                            {card.status === "SYNCED" ? "متزامن" : "يتطلب انتباهاً"}
                          </span>
                          <ExternalLink className="h-3 w-3 text-[#5C534B]" />
                        </div>
                        <p className="mt-1.5 text-xs font-bold text-[#171412] dark:text-stone-100">
                          {card.labelAr}
                        </p>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#5C534B] dark:text-stone-400">
                          {card.summaryAr}
                        </p>
                      </Link>
                    ))}
                  </div>
                </section>

                {/* 6 Structured Settings Tabs (Single-Row Non-Wrapping Rail) */}
                <SindeanTabsBar<SettingsTabKey>
                  ariaLabel="أقسام إعدادات المصنع"
                  variant="emerald"
                  activeKey={activeTab}
                  onChange={setActiveTab}
                  items={[
                    {
                      key: "identity",
                      label: "1. هوية المصنع والضريبة",
                      icon: <Building2 className="h-4 w-4" />,
                    },
                    {
                      key: "calendar",
                      label: "2. ساعات العمل والورديات",
                      icon: <CalendarClock className="h-4 w-4" />,
                    },
                    {
                      key: "operations",
                      label: "3. التشغيل والمحطات وSLA",
                      icon: <Factory className="h-4 w-4" />,
                    },
                    {
                      key: "finance_inventory",
                      label: "4. المالية والمخزون",
                      icon: <CreditCard className="h-4 w-4" />,
                    },
                    {
                      key: "tracking_comms",
                      label: "5. التتبع العام والإشعارات",
                      icon: <Radio className="h-4 w-4" />,
                    },
                    {
                      key: "backups_audit",
                      label: "6. الطباعة والنسخ الاحتياطي",
                      badge: workspace.snapshots.length,
                      icon: <ArchiveRestore className="h-4 w-4" />,
                    },
                  ]}
                />

                {/* TAB 1: FACTORY IDENTITY, VAT & SECURITY */}
                {activeTab === "identity" && identityDraft && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await runAction({
                        action: "SAVE_IDENTITY_AND_LOCALE",
                        identity: identityDraft,
                        syncToPublicTracking: syncNameToTracking,
                        reasonAr: identityReason,
                      });
                      setIdentityReason("");
                    }}
                    className="space-y-4 rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-2xs dark:border-[#2F2924] dark:bg-[#1B1815]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE2D6] pb-3 dark:border-[#2F2924]">
                      <div>
                        <h2 className="font-display text-base font-bold text-[#171412] dark:text-white">
                          الهوية التجارية للمصنع والضريبة والضمان والأمان
                        </h2>
                        <p className="text-xs text-[#5C534B] dark:text-stone-400">
                          {perms.scopeSummaryAr}
                        </p>
                      </div>
                      <SindeanStatusBadge tone="emerald">
                        العملة: {identityDraft.currencyCode} ({identityDraft.currencySymbolAr})
                      </SindeanStatusBadge>
                    </div>

                    <div className="grid items-stretch gap-4 md:grid-cols-2 lg:grid-cols-3">
                      <SindeanFormField label="اسم المصنع بالعربية" htmlFor="settings-factory-ar">
                        <input
                          id="settings-factory-ar"
                          type="text"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.factoryNameAr}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              factoryNameAr: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs font-semibold dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField label="اسم المصنع بالإنجليزية" htmlFor="settings-factory-en">
                        <input
                          id="settings-factory-en"
                          type="text"
                          dir="ltr"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.factoryNameEn}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              factoryNameEn: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField label="المدينة والمنطقة الصناعية" htmlFor="settings-zone-ar">
                        <input
                          id="settings-zone-ar"
                          type="text"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.industrialZoneAr}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              industrialZoneAr: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField
                        label="ضريبة القيمة المضافة الافتراضية"
                        hint="نقطة أساس: 1500 = 15%"
                        htmlFor="settings-vat-bps"
                      >
                        <input
                          id="settings-vat-bps"
                          type="number"
                          min={0}
                          max={3000}
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.defaultVatRateBps}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              defaultVatRateBps: Number(e.target.value),
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField
                        label="مدة الضمان المصنعي (سنوات)"
                        hint="تُعتمد في المستندات والكتالوج"
                        htmlFor="settings-warranty-years"
                      >
                        <input
                          id="settings-warranty-years"
                          type="number"
                          min={1}
                          max={30}
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.warrantyYears}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              warrantyYears: Number(e.target.value),
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField
                        label="مهلة انتهاء الجلسة الداخلية (دقيقة)"
                        hint="تُطبق على جلسات موظفي المنصة"
                        htmlFor="settings-session-timeout"
                      >
                        <input
                          id="settings-session-timeout"
                          type="number"
                          min={15}
                          max={1440}
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.sessionTimeoutMinutes}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              sessionTimeoutMinutes: Number(e.target.value),
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField label="الهاتف الرسمي للمصنع" htmlFor="settings-phone">
                        <input
                          id="settings-phone"
                          type="text"
                          dir="ltr"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.officialPhone}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              officialPhone: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField label="البريد التشغيلي الرسمي" htmlFor="settings-email">
                        <input
                          id="settings-email"
                          type="email"
                          dir="ltr"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.officialEmail}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              officialEmail: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-mono text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>

                      <SindeanFormField label="مرجع السجل الصناعي" htmlFor="settings-cr">
                        <input
                          id="settings-cr"
                          type="text"
                          disabled={!perms.canEditIdentity}
                          value={identityDraft.commercialRegHintAr}
                          onChange={(e) =>
                            setIdentityDraft({
                              ...identityDraft,
                              commercialRegHintAr: e.target.value,
                            })
                          }
                          className="h-10 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 text-xs dark:border-stone-700 dark:bg-stone-800"
                        />
                      </SindeanFormField>
                    </div>

                    {perms.canEditIdentity && (
                      <div className="space-y-3 border-t border-[#E6DDD1] pt-3 dark:border-stone-800">
                        <label className="flex items-center gap-2 text-xs font-semibold">
                          <input
                            type="checkbox"
                            checked={syncNameToTracking}
                            onChange={(e) => setSyncNameToTracking(e.target.checked)}
                          />
                          <span>
                            مزامنة اسم المصنع تلقائياً مع صفحة التتبع العامة (الشاشة 21)
                          </span>
                        </label>
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            value={identityReason}
                            onChange={(e) => setIdentityReason(e.target.value)}
                            required
                            minLength={4}
                            placeholder="سبب تعديل هوية المصنع أو الضريبة (إلزامي لسجل التدقيق)..."
                            className="min-w-56 flex-1 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-800"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563E] disabled:opacity-50"
                          >
                            <Save className="h-4 w-4" />
                            <span>حفظ الهوية والضريبة</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {activeTab === "calendar" && workspace.calendar && (
                  <CalendarSettingsPanel
                    calendar={workspace.calendar}
                    canEdit={perms.canEditCalendar}
                    busy={busy}
                    onSave={async (next, reasonAr) => {
                      await runAction({
                        action: "SAVE_WORKING_CALENDAR",
                        calendar: next,
                        reasonAr,
                      });
                    }}
                  />
                )}

                {activeTab === "operations" &&
                  workspace.productionBoard &&
                  workspace.delayCenter &&
                  workspace.operationalSla && (
                    <OperationsSlaPanel
                      referenceDurations={
                        workspace.productionBoard.referenceDurations
                      }
                      stationCapacities={
                        workspace.productionBoard.stationCapacities
                      }
                      boardStaleHours={
                        workspace.productionBoard.staleThresholdHours
                      }
                      delayStaleHours={workspace.delayCenter.staleThresholdHours}
                      alertCooldownMinutes={
                        workspace.delayCenter.alertCooldownMinutes
                      }
                      operationalSla={workspace.operationalSla}
                      canEdit={perms.canEditOperations}
                      busy={busy}
                      onSave={async (params) => {
                        await runAction({
                          action: "SAVE_OPERATIONS_AND_SLA",
                          ...params,
                        });
                      }}
                    />
                  )}

                {activeTab === "finance_inventory" &&
                  workspace.finance &&
                  workspace.inventory && (
                    <FinanceInventoryPanel
                      finance={workspace.finance}
                      inventory={workspace.inventory}
                      canEditFinance={perms.canEditFinance}
                      canEditInventory={perms.canEditInventory}
                      busy={busy}
                      onSave={async (params) => {
                        await runAction({
                          action: "SAVE_FINANCE_AND_INVENTORY",
                          ...params,
                        });
                      }}
                    />
                  )}

                {activeTab === "tracking_comms" && workspace.publicTracking && (
                  <TrackingCommsPanel
                    publicTracking={workspace.publicTracking}
                    commsPolicies={workspace.commsPolicies}
                    canEdit={perms.canEditTrackingComms}
                    busy={busy}
                    onSaveTracking={async (next, reasonAr) => {
                      await runAction({
                        action: "SAVE_TRACKING_AND_COMMS",
                        publicTracking: next,
                        reasonAr,
                      });
                    }}
                    onToggleCommsPolicy={async (policy, reasonAr) => {
                      await runAction({
                        action: "SAVE_TRACKING_AND_COMMS",
                        commsPolicyUpdate: policy,
                        reasonAr,
                      });
                    }}
                  />
                )}

                {activeTab === "backups_audit" &&
                  workspace.printSettings &&
                  currentLivePayload && (
                    <PrintBackupAuditPanel
                      printSettings={workspace.printSettings}
                      currentLivePayload={currentLivePayload}
                      snapshots={workspace.snapshots}
                      auditEvents={workspace.auditEvents}
                      permissions={perms}
                      busy={busy}
                      onSavePrint={async (next, reasonAr) => {
                        await runAction({
                          action: "SAVE_PRINT_STANDARDS",
                          printSettings: next,
                          reasonAr,
                        });
                      }}
                      onCreateSnapshot={async (titleAr, notesAr) => {
                        await runAction({
                          action: "CREATE_SNAPSHOT",
                          titleAr,
                          notesAr,
                        });
                      }}
                      onRestoreSnapshot={async (snapshotCode, reasonAr) => {
                        await runAction({
                          action: "RESTORE_SNAPSHOT",
                          snapshotCode,
                          reasonAr,
                        });
                      }}
                      onResetDefaults={async (reasonAr) => {
                        await runAction({
                          action: "RESET_DEFAULT_SETTINGS",
                          reasonAr,
                        });
                      }}
                      onOpenJsonModal={() => setJsonModalOpen(true)}
                    />
                  )}

                <footer className="flex flex-wrap items-center justify-between gap-2 pb-4 text-[11px] text-[#5C534B] dark:text-stone-500">
                  <span>
                    منصة سنديان لإدارة مصنع أبواب WPC — الرياض · الشاشة 24-settings (إعدادات المصنع العامة والنظام)
                  </span>
                  <span>
                    آخر تحديث مرجعي:{" "}
                    {formatRiyadhSettingsDateTime(workspace.healthSummary.lastUpdatedAt)}
                  </span>
                </footer>
              </>
            )}
          </main>

      <SettingsJsonModal
        open={jsonModalOpen}
        busy={busy}
        lastImportReport={lastImportReport}
        onClose={() => setJsonModalOpen(false)}
        onExport={handleExportJson}
        onImport={async (rawJson, reasonAr) => {
          const res = await runAction({
            action: "IMPORT_SETTINGS_JSON",
            rawJson,
            reasonAr,
          });
          if (res?.importReport) setLastImportReport(res.importReport);
        }}
      />

      {/* Fixed Bottom-Corner Toasts (Zero Layout Shift) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 left-4 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
              t.kind === "success"
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : t.kind === "warn"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-rose-400 bg-rose-50 text-rose-950"
            }`}
          >
            {t.kind === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </SindeanAppShell>
  );
}
