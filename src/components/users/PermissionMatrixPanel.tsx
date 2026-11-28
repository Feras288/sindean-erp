"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Info,
  Lock,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  IAM_PERMISSIONS,
  IAM_PERMISSION_CATEGORIES,
  IAM_ROLES,
  IAM_ROLE_ORDER,
} from "@/domain/users/config";
import { getRolePermissionDecision } from "@/domain/users/engine";
import type {
  IamPermissionCategory,
  IamPermissionId,
  IamPermissionLevel,
  IamRoleKey,
} from "@/domain/users/types";

interface PermissionMatrixPanelProps {
  darkMode: boolean;
  initialFocusRole?: IamRoleKey | null;
}

const LEVEL_META: Record<
  IamPermissionLevel,
  {
    labelAr: string;
    shortAr: string;
    lightClass: string;
    darkClass: string;
  }
> = {
  ALLOW_ALL: {
    labelAr: "مسموح",
    shortAr: "مسموح",
    lightClass: "border-emerald-300 bg-emerald-50 text-emerald-900",
    darkClass: "border-emerald-500/40 bg-emerald-950/60 text-emerald-200",
  },
  ALLOW_SCOPED: {
    labelAr: "ضمن النطاق",
    shortAr: "نطاق",
    lightClass: "border-amber-300 bg-amber-50 text-amber-950",
    darkClass: "border-amber-500/40 bg-amber-950/60 text-amber-200",
  },
  DENY: {
    labelAr: "غير مسموح",
    shortAr: "منع",
    lightClass: "border-stone-200 bg-stone-50 text-stone-500",
    darkClass: "border-stone-700 bg-stone-900/60 text-stone-500",
  },
};

export function PermissionMatrixPanel({
  darkMode,
  initialFocusRole = null,
}: PermissionMatrixPanelProps) {
  const [categoryFilter, setCategoryFilter] = useState<
    IamPermissionCategory | "ALL"
  >("ALL");
  const [roleFilter, setRoleFilter] = useState<IamRoleKey | "ALL">(
    initialFocusRole ?? "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCell, setSelectedCell] = useState<{
    roleId: IamRoleKey;
    permissionId: IamPermissionId;
  }>({
    roleId: initialFocusRole ?? "sales_rep",
    permissionId: "payments.confirm",
  });
  const [mobileSelectedRole, setMobileSelectedRole] = useState<IamRoleKey>(
    initialFocusRole ?? "sales_rep"
  );

  const visibleRoles = useMemo(
    () =>
      roleFilter === "ALL"
        ? IAM_ROLE_ORDER
        : IAM_ROLE_ORDER.filter((r) => r === roleFilter),
    [roleFilter]
  );

  const visiblePermissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return IAM_PERMISSIONS.filter((p) => {
      if (categoryFilter !== "ALL" && p.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.nameAr.toLowerCase().includes(q) ||
        p.descriptionAr.toLowerCase().includes(q) ||
        p.permissionId.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const groupedPermissions = useMemo(() => {
    return IAM_PERMISSION_CATEGORIES.map((cat) => ({
      category: cat,
      items: visiblePermissions.filter((p) => p.category === cat.key),
    })).filter((g) => g.items.length > 0);
  }, [visiblePermissions]);

  const selectedRoleDef = IAM_ROLES[selectedCell.roleId];
  const selectedPermDef = IAM_PERMISSIONS.find(
    (p) => p.permissionId === selectedCell.permissionId
  )!;
  const selectedDecision = getRolePermissionDecision(
    selectedCell.roleId,
    selectedCell.permissionId
  );

  const cardBg = darkMode
    ? "bg-[#1E1A17] border-[#332C26] text-[#F5EFE6]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const subtleBg = darkMode
    ? "bg-[#26211D] border-[#3A322B]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  return (
    <div className="space-y-4">
      {/* Read-only Governance & Separation of Duties Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between ${cardBg}`}
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-300">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold">
                مصفوفة الأدوار والصلاحيات ونطاق الوصول (للعرض فقط)
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                <Eye className="h-3.5 w-3.5" />
                قراءة فقط — لا تتغير بالنقر
              </span>
            </div>
            <p className={`mt-1 text-xs leading-relaxed ${mutedText}`}>
              تميّز المصفوفة بين <strong>الدور</strong> (نوع الإجراء المسموح) و
              <strong>نطاق الوصول</strong> (البيانات والكيانات المصرح بها مثل محطة العامل أو حساب الموزع المرتبط فقط). انقر على أي خلية لعرض تفسير الصلاحية ومبدأ فصل الواجبات.
            </p>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900">
            <CheckCircle2 className="h-3.5 w-3.5" />
            مسموح (كامل)
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-950">
            <Shield className="h-3.5 w-3.5" />
            ضمن النطاق
          </span>
          <span className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
            <XCircle className="h-3.5 w-3.5" />
            غير مسموح
          </span>
        </div>
      </div>

      {/* Separation of Duties (SoD) Quick Highlights */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            title: "فصل تسجيل الدفعة عن تأكيدها",
            desc: "مندوب المبيعات يسجّل دفعة معلقة فقط؛ التأكيد حصري للمالية ومدير المصنع.",
            roleId: "sales_rep" as IamRoleKey,
            permissionId: "payments.confirm" as IamPermissionId,
          },
          {
            title: "فصل إنشاء الطلب عن اعتماده",
            desc: "المنسق والمندوب ينشئان ويراجعان الطلب؛ الاعتماد وتوليد الأبواب لمدير المصنع.",
            roleId: "coordinator" as IamRoleKey,
            permissionId: "orders.approve" as IamPermissionId,
          },
          {
            title: "نطاق عامل المحطة الواحدة",
            desc: "العامل يشغّل محطته المسندة فقط ولا يعدّل القواعد ولا يعتمد المراجعات.",
            roleId: "station_worker" as IamRoleKey,
            permissionId: "station.operate" as IamPermissionId,
          },
          {
            title: "عزل الموزع والعميل الخارجي",
            desc: "الموزع يرى طلبات حسابه المرتبط فقط (وفق billingPartyId) دون سائر الموزعين.",
            roleId: "distributor" as IamRoleKey,
            permissionId: "orders.view_scoped" as IamPermissionId,
          },
        ].map((item) => (
          <button
            key={item.title}
            type="button"
            onClick={() => {
              setSelectedCell({
                roleId: item.roleId,
                permissionId: item.permissionId,
              });
              setMobileSelectedRole(item.roleId);
            }}
            className={`rounded-xl border p-3 text-right transition hover:border-emerald-500/60 ${subtleBg}`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[#0E6B4E] dark:text-emerald-400">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{item.title}</span>
            </div>
            <p className={`mt-1 text-[11px] leading-relaxed ${mutedText}`}>
              {item.desc}
            </p>
          </button>
        ))}
      </div>

      {/* Filters + Cell Explanation Inspector */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`rounded-2xl border p-4 xl:col-span-2 ${cardBg}`}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search
                className={`pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedText}`}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم الصلاحية أو الرمز..."
                className={`w-full rounded-xl border py-2 pr-9 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none ${
                  darkMode
                    ? "border-[#3A322B] bg-[#161311] text-[#F5EFE6]"
                    : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]"
                }`}
              />
            </div>

            <select
              aria-label="تصفية حسب مجموعة الصلاحيات"
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(
                  e.target.value as IamPermissionCategory | "ALL"
                )
              }
              className={`rounded-xl border px-3 py-2 text-xs focus:border-[#0E6B4E] focus:outline-none ${
                darkMode
                  ? "border-[#3A322B] bg-[#161311] text-[#F5EFE6]"
                  : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]"
              }`}
            >
              <option value="ALL">جميع مجموعات الصلاحيات (8)</option>
              {IAM_PERMISSION_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.labelAr}
                </option>
              ))}
            </select>

            <select
              aria-label="تصفية حسب الدور"
              value={roleFilter}
              onChange={(e) => {
                const next = e.target.value as IamRoleKey | "ALL";
                setRoleFilter(next);
                if (next !== "ALL") setMobileSelectedRole(next);
              }}
              className={`rounded-xl border px-3 py-2 text-xs focus:border-[#0E6B4E] focus:outline-none ${
                darkMode
                  ? "border-[#3A322B] bg-[#161311] text-[#F5EFE6]"
                  : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]"
              }`}
            >
              <option value="ALL">جميع الأدوار المعتمدة (10)</option>
              {IAM_ROLE_ORDER.map((rId) => (
                <option key={rId} value={rId}>
                  {IAM_ROLES[rId].nameAr} ({IAM_ROLES[rId].accountType === "EXTERNAL" ? "خارجي" : "داخلي"})
                </option>
              ))}
            </select>
          </div>
          <p className={`mt-2.5 text-[11px] ${mutedText}`}>
            يُعرض حالياً{" "}
            <span className="font-mono font-bold" dir="ltr">
              {visiblePermissions.length}
            </span>{" "}
            صلاحية عبر{" "}
            <span className="font-mono font-bold" dir="ltr">
              {visibleRoles.length}
            </span>{" "}
            أدوار. جميع الرموز البرمجية للأدوار موحدة وثابتة عبر كامل منصة سنديان.
          </p>
        </div>

        {/* Selected Cell Inspector */}
        <div
          className={`rounded-2xl border p-4 ${cardBg}`}
          data-testid="permission-inspector-card"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0E6B4E] dark:text-emerald-400">
              <Info className="h-4 w-4" />
              تفسير الخلية المحددة (قراءة فقط)
            </span>
            <span
              className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-700 dark:bg-stone-800 dark:text-stone-300"
              dir="ltr"
            >
              {selectedPermDef.permissionId}
            </span>
          </div>
          <div className="mt-2.5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className={mutedText}>الدور:</span>
              <span className="font-bold">
                {selectedRoleDef.nameAr}{" "}
                <span className="font-mono text-[11px] opacity-70" dir="ltr">
                  ({selectedRoleDef.roleId})
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className={mutedText}>الصلاحية:</span>
              <span className="font-bold">{selectedPermDef.nameAr}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className={mutedText}>النتيجة:</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  darkMode
                    ? LEVEL_META[selectedDecision.level].darkClass
                    : LEVEL_META[selectedDecision.level].lightClass
                }`}
              >
                {LEVEL_META[selectedDecision.level].labelAr}
              </span>
            </div>
            <div className={`rounded-xl border p-2.5 text-[11px] leading-relaxed ${subtleBg}`}>
              <div>
                <span className="font-bold">نطاق البيانات: </span>
                <span>{selectedDecision.scopeLabelAr}</span>
              </div>
              <div className="mt-1">
                <span className="font-bold">السبب والسياسة: </span>
                <span>{selectedDecision.rationaleAr}</span>
              </div>
              {selectedPermDef.sodPairHintAr && (
                <div className="mt-1 flex items-start gap-1 text-[#99612B] dark:text-amber-300">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{selectedPermDef.sodPairHintAr}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Desktop & Tablet Scrollable Matrix (hidden on small mobile so it's never shrunk unreadably) */}
      <div className={`hidden md:block rounded-2xl border overflow-hidden ${cardBg}`}>
        <div className="overflow-x-auto max-h-[640px]">
          <table className="w-full border-collapse text-right text-xs">
            <thead
              className={`sticky top-0 z-20 ${
                darkMode
                  ? "bg-[#171412] border-b border-[#3A322B]"
                  : "bg-[#F2EDE6] border-b border-[#DDD2C3]"
              }`}
            >
              <tr>
                <th
                  className={`sticky right-0 z-30 min-w-[230px] p-3 font-bold ${
                    darkMode ? "bg-[#171412]" : "bg-[#F2EDE6]"
                  }`}
                >
                  الصلاحية والمجال
                </th>
                {visibleRoles.map((rId) => {
                  const r = IAM_ROLES[rId];
                  const isColSelected = selectedCell.roleId === rId;
                  return (
                    <th
                      key={rId}
                      className={`min-w-[116px] p-2.5 text-center align-bottom transition ${
                        isColSelected
                          ? darkMode
                            ? "bg-emerald-950/60"
                            : "bg-emerald-50"
                          : ""
                      }`}
                    >
                      <div className="font-bold leading-tight">{r.shortNameAr}</div>
                      <div
                        className={`mt-0.5 font-mono text-[10px] ${mutedText}`}
                        dir="ltr"
                      >
                        {r.roleId}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          r.accountType === "EXTERNAL"
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                        }`}
                      >
                        {r.accountType === "EXTERNAL" ? "خارجي" : "داخلي"}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {groupedPermissions.map((group) => (
                <React.Fragment key={group.category.key}>
                  <tr
                    className={
                      darkMode
                        ? "bg-[#26211D] text-amber-300"
                        : "bg-[#FAF6F0] text-[#99612B]"
                    }
                  >
                    <td
                      colSpan={visibleRoles.length + 1}
                      className="px-3 py-2 text-xs font-bold"
                    >
                      <span>{group.category.labelAr}</span>
                      <span className={`mr-2 font-normal text-[11px] ${mutedText}`}>
                        — {group.category.descriptionAr}
                      </span>
                    </td>
                  </tr>
                  {group.items.map((perm) => {
                    const isRowSelected =
                      selectedCell.permissionId === perm.permissionId;
                    return (
                      <tr
                        key={perm.permissionId}
                        className={`border-t transition ${
                          darkMode ? "border-[#2E2823]" : "border-[#EFE7DC]"
                        } ${
                          isRowSelected
                            ? darkMode
                              ? "bg-emerald-950/25"
                              : "bg-emerald-50/40"
                            : darkMode
                              ? "hover:bg-[#241F1B]"
                              : "hover:bg-[#FAF8F5]"
                        }`}
                      >
                        <td
                          className={`sticky right-0 z-10 p-3 align-middle ${
                            isRowSelected
                              ? darkMode
                                ? "bg-[#1A2621]"
                                : "bg-emerald-50/90"
                              : darkMode
                                ? "bg-[#1E1A17]"
                                : "bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-semibold">
                            <span>{perm.nameAr}</span>
                            {perm.sensitivity === "CRITICAL" && (
                              <span
                                title="صلاحية حساسة تتطلب فصلاً صارماً للواجبات"
                                className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300"
                              >
                                حساسة
                              </span>
                            )}
                          </div>
                          <div
                            className={`mt-0.5 font-mono text-[10px] ${mutedText}`}
                            dir="ltr"
                          >
                            {perm.permissionId}
                          </div>
                        </td>
                        {visibleRoles.map((rId) => {
                          const decision = getRolePermissionDecision(
                            rId,
                            perm.permissionId
                          );
                          const isCellSelected =
                            selectedCell.roleId === rId &&
                            selectedCell.permissionId === perm.permissionId;
                          const lvl = LEVEL_META[decision.level];
                          return (
                            <td
                              key={`${rId}-${perm.permissionId}`}
                              className={`p-1.5 text-center align-middle ${
                                selectedCell.roleId === rId
                                  ? darkMode
                                    ? "bg-emerald-950/20"
                                    : "bg-emerald-50/30"
                                  : ""
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedCell({
                                    roleId: rId,
                                    permissionId: perm.permissionId,
                                  })
                                }
                                title={`${IAM_ROLES[rId].nameAr} — ${perm.nameAr}: ${decision.scopeLabelAr}`}
                                className={`inline-flex w-full items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                                  darkMode ? lvl.darkClass : lvl.lightClass
                                } ${
                                  isCellSelected
                                    ? "ring-2 ring-[#0E6B4E] ring-offset-1"
                                    : "hover:opacity-90"
                                }`}
                              >
                                {decision.level === "ALLOW_ALL" && (
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                )}
                                {decision.level === "ALLOW_SCOPED" && (
                                  <Shield className="h-3.5 w-3.5 shrink-0" />
                                )}
                                {decision.level === "DENY" && (
                                  <XCircle className="h-3.5 w-3.5 shrink-0 opacity-60" />
                                )}
                                <span>{lvl.shortAr}</span>
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile (390px) Dedicated Role-by-Role Permission Cards — never shrinks desktop table! */}
      <div className="space-y-3 md:hidden">
        <div className={`rounded-2xl border p-3.5 ${cardBg}`}>
          <label className="block text-xs font-bold">
            اختر الدور لاستعراض صلاحياته ونطاقه (عرض الجوال)
          </label>
          <select
            value={mobileSelectedRole}
            onChange={(e) => {
              const next = e.target.value as IamRoleKey;
              setMobileSelectedRole(next);
              setSelectedCell((prev) => ({ ...prev, roleId: next }));
            }}
            className={`mt-2 w-full rounded-xl border px-3 py-2 text-xs font-semibold ${
              darkMode
                ? "border-[#3A322B] bg-[#161311] text-[#F5EFE6]"
                : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]"
            }`}
          >
            {IAM_ROLE_ORDER.map((rId) => (
              <option key={rId} value={rId}>
                {IAM_ROLES[rId].nameAr} ({rId})
              </option>
            ))}
          </select>
          <p className={`mt-2 text-xs leading-relaxed ${mutedText}`}>
            <strong>سياسة النطاق: </strong>
            {IAM_ROLES[mobileSelectedRole].scopePolicyAr}
          </p>
        </div>

        {groupedPermissions.map((group) => (
          <div
            key={group.category.key}
            className={`rounded-2xl border p-3.5 space-y-2 ${cardBg}`}
          >
            <h3 className="text-xs font-bold text-[#99612B] dark:text-amber-300">
              {group.category.labelAr}
            </h3>
            <div className="space-y-2">
              {group.items.map((perm) => {
                const decision = getRolePermissionDecision(
                  mobileSelectedRole,
                  perm.permissionId
                );
                const lvl = LEVEL_META[decision.level];
                return (
                  <button
                    key={perm.permissionId}
                    type="button"
                    onClick={() =>
                      setSelectedCell({
                        roleId: mobileSelectedRole,
                        permissionId: perm.permissionId,
                      })
                    }
                    className={`w-full rounded-xl border p-2.5 text-right ${subtleBg}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{perm.nameAr}</span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          darkMode ? lvl.darkClass : lvl.lightClass
                        }`}
                      >
                        {lvl.labelAr}
                      </span>
                    </div>
                    <p className={`mt-1 text-[11px] ${mutedText}`}>
                      {decision.scopeLabelAr}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
