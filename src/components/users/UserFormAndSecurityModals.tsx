"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Factory,
  KeyRound,
  LogOut,
  Power,
  ShieldAlert,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import {
  IAM_DISABLE_REASONS,
  IAM_ROLES,
  IAM_ROLE_ORDER,
} from "@/domain/users/config";
import {
  checkLastAdminProtection,
  computeRoleChangeImpact,
  normalizeSaudiMobile,
  roleHasAdminManagement,
  validateRoleBindings,
} from "@/domain/users/engine";
import type {
  DisableReasonCode,
  IamCommercialAccountRef,
  IamFactoryStationRef,
  IamRoleKey,
  IamUserDto,
} from "@/domain/users/types";

interface CreateEditUserModalProps {
  open: boolean;
  mode: "create" | "edit";
  user: IamUserDto | null;
  allUsers: IamUserDto[];
  actingUserId: string;
  stations: IamFactoryStationRef[];
  commercialAccounts: IamCommercialAccountRef[];
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (data: {
    targetUserId?: string;
    fullName: string;
    mobile: string;
    email: string;
    roleId: IamRoleKey;
    assignedStationId: string | null;
    assignedStationCode: CatalogStation5Code | null;
    linkedDistributorId: string | null;
    linkedCustomerId: string | null;
    salesScopeId: string | null;
    notesAr: string;
    changeReasonAr: string;
    idempotencyKey: string;
  }) => Promise<void>;
}

export function CreateEditUserModal({
  open,
  mode,
  user,
  allUsers,
  actingUserId,
  stations,
  commercialAccounts,
  darkMode,
  busy,
  onClose,
  onSubmit,
}: CreateEditUserModalProps) {
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState<IamRoleKey>("station_worker");
  const [stationCode, setStationCode] = useState<string>("");
  const [distributorId, setDistributorId] = useState<string>("");
  const [customerId, setCustomerId] = useState<string>("");
  const [accountSearch, setAccountSearch] = useState("");
  const [salesScopeId, setSalesScopeId] = useState("");
  const [notesAr, setNotesAr] = useState("");
  const [changeReasonAr, setChangeReasonAr] = useState("");
  const [confirmRoleChange, setConfirmRoleChange] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [submitKey, setSubmitKey] = useState("");

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    setAccountSearch("");
    setConfirmRoleChange(false);
    setSubmitKey(`idem-${Date.now()}-${Math.floor(Math.random() * 100000)}`);

    if (mode === "edit" && user) {
      setFullName(user.fullName);
      setMobile(user.mobile);
      setEmail(user.email ?? "");
      setRoleId(user.roleId);
      setStationCode(user.assignedStationCode ?? "");
      setDistributorId(user.linkedDistributorId ?? "");
      setCustomerId(user.linkedCustomerId ?? "");
      setSalesScopeId(user.salesScopeId ?? "");
      setNotesAr(user.notesAr ?? "");
      setChangeReasonAr("");
    } else {
      setFullName("");
      setMobile("");
      setEmail("");
      setRoleId("station_worker");
      setStationCode("");
      setDistributorId("");
      setCustomerId("");
      setSalesScopeId("");
      setNotesAr("");
      setChangeReasonAr("");
    }
  }, [open, mode, user]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  const roleDef = IAM_ROLES[roleId];
  const parsedMobile = useMemo(() => normalizeSaudiMobile(mobile), [mobile]);

  const distributors = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return commercialAccounts.filter(
      (a) =>
        a.accountType === "DISTRIBUTOR" &&
        (!q ||
          a.displayName.toLowerCase().includes(q) ||
          a.accountId.toLowerCase().includes(q) ||
          a.city.toLowerCase().includes(q))
    );
  }, [commercialAccounts, accountSearch]);

  const customers = useMemo(() => {
    const q = accountSearch.trim().toLowerCase();
    return commercialAccounts.filter(
      (a) =>
        a.accountType === "CUSTOMER" &&
        (!q ||
          a.displayName.toLowerCase().includes(q) ||
          a.accountId.toLowerCase().includes(q) ||
          a.city.toLowerCase().includes(q))
    );
  }, [commercialAccounts, accountSearch]);

  const roleChanged = mode === "edit" && user !== null && user.roleId !== roleId;

  const roleImpact = useMemo(() => {
    if (!roleChanged || !user) return null;
    return computeRoleChangeImpact({
      user,
      nextRoleId: roleId,
      allUsers: allUsers.map((u) => ({
        userId: u.userId,
        roleId: u.roleId,
        status: u.status,
      })),
      actingUserId,
    });
  }, [roleChanged, user, roleId, allUsers, actingUserId]);

  if (!open) return null;

  const modalBg = darkMode
    ? "bg-[#1E1A17] border-[#3A322B] text-[#F5EFE6]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const inputBg = darkMode
    ? "border-[#3A322B] bg-[#14110F] text-[#F5EFE6]"
    : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setLocalError(null);

    const selectedSt = stations.find((s) => s.stationCode === stationCode) ?? null;

    const validation = validateRoleBindings(
      {
        fullName,
        mobile,
        roleId,
        assignedStationId: roleDef.requiresStation ? selectedSt?.stationId ?? null : null,
        assignedStationCode: roleDef.requiresStation
          ? (selectedSt?.stationCode ?? null)
          : null,
        linkedDistributorId: roleDef.requiresDistributor ? distributorId || null : null,
        linkedCustomerId: roleDef.requiresCustomer ? customerId || null : null,
        salesScopeId: roleId === "sales_rep" ? salesScopeId : null,
      },
      stations,
      commercialAccounts
    );

    if (!validation.valid) {
      setLocalError(validation.errors[0] ?? "يرجى استكمال الحقول الإلزامية.");
      return;
    }

    if (roleImpact?.blockedByLastAdmin) {
      setLocalError(
        roleImpact.blockedReasonAr ?? "ممنوع بسبب حماية آخر حساب إداري نشط."
      );
      return;
    }

    if (roleChanged && !confirmRoleChange) {
      setLocalError(
        "يرجى تأكيد مراجعة فروق الصلاحيات والارتباطات قبل حفظ تغيير الدور."
      );
      return;
    }

    await onSubmit({
      targetUserId: user?.userId,
      fullName: fullName.trim(),
      mobile: mobile.trim(),
      email: email.trim(),
      roleId,
      assignedStationId: roleDef.requiresStation
        ? selectedSt?.stationId ?? null
        : null,
      assignedStationCode: roleDef.requiresStation
        ? (selectedSt?.stationCode ?? null)
        : null,
      linkedDistributorId: roleDef.requiresDistributor
        ? distributorId || null
        : null,
      linkedCustomerId: roleDef.requiresCustomer ? customerId || null : null,
      salesScopeId: roleId === "sales_rep" ? salesScopeId.trim() || null : null,
      notesAr: notesAr.trim(),
      changeReasonAr: changeReasonAr.trim(),
      idempotencyKey: submitKey,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "create" ? "إنشاء مستخدم جديد" : "تعديل بيانات المستخدم"}
    >
      <div
        className={`flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${modalBg}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-inherit px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0E6B4E]/15 text-[#0E6B4E] dark:text-emerald-300">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">
                {mode === "create"
                  ? "إنشاء مستخدم جديد (إدارياً — دون تسجيل ذاتي)"
                  : `تعديل الحساب: ${user?.fullName}`}
              </h2>
              <p className={`text-xs ${mutedText}`}>
                {mode === "create"
                  ? "يُنشأ الحساب بحالة «بانتظار التفعيل» مع كلمة مرور مؤقتة لمرة واحدة وتعيين نطاق بيانات مطابق للدور."
                  : `معرف الحساب الثابت: ${user?.userId} — أي تغيير في الدور يعيد تقييم الارتباطات تلقائياً.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-75 hover:opacity-100"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <form
          onSubmit={handleSubmit}
          className="flex-1 space-y-4 overflow-y-auto px-5 py-4"
        >
          {localError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-400 bg-rose-50 p-3 text-xs font-semibold text-rose-900 dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200"
            >
              <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{localError}</span>
            </div>
          )}

          {/* Core Identity Fields */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">
                الاسم الكامل <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: م. عبدالرحمن الشمري"
                className={`w-full rounded-xl border px-3 py-2 text-xs focus:border-[#0E6B4E] focus:outline-none ${inputBg}`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                رقم الجوال السعودي (معرف الدخول) <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                dir="ltr"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="05XXXXXXXX أو +9665XXXXXXXX"
                className={`w-full rounded-xl border px-3 py-2 font-mono text-xs focus:border-[#0E6B4E] focus:outline-none ${inputBg}`}
              />
              <div className={`mt-1 text-[11px] ${mutedText}`}>
                {mobile.trim() ? (
                  parsedMobile ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      صيغة صالحة — الموحّد:{" "}
                      <span className="font-mono" dir="ltr">
                        {parsedMobile.normalized}
                      </span>
                    </span>
                  ) : (
                    <span className="text-rose-600 dark:text-rose-400">
                      أدخل رقماً سعودياً بصيغة 05XXXXXXXX أو +9665XXXXXXXX (بيانات اختبارية فقط).
                    </span>
                  )
                ) : (
                  "يُوحَّد الرقم داخلياً لمنع تكرار الحسابات عبر الصيغ المكافئة."
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">
                الدور الوظيفي <span className="text-rose-600">*</span>
              </label>
              <select
                value={roleId}
                onChange={(e) => {
                  const next = e.target.value as IamRoleKey;
                  setRoleId(next);
                  setConfirmRoleChange(false);
                }}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold focus:border-[#0E6B4E] focus:outline-none ${inputBg}`}
              >
                {IAM_ROLE_ORDER.map((rKey) => {
                  const r = IAM_ROLES[rKey];
                  return (
                    <option key={rKey} value={rKey}>
                      {r.nameAr} — {r.accountType === "EXTERNAL" ? "خارجي" : "داخلي"} ({rKey})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                نوع الحساب والنطاق المشتق
              </label>
              <div
                className={`flex h-[34px] items-center justify-between rounded-xl border px-3 text-xs ${inputBg}`}
              >
                <span className="font-bold">
                  {roleDef.accountType === "EXTERNAL"
                    ? "حساب خارجي (بوابة 20-portal)"
                    : "حساب داخلي (موظف مصنع)"}
                </span>
                <span className="font-mono text-[11px] opacity-70" dir="ltr">
                  {roleDef.accountType}
                </span>
              </div>
            </div>
          </div>

          <div
            className={`rounded-xl border p-3 text-xs ${
              darkMode
                ? "border-[#3A322B] bg-[#26211D]"
                : "border-[#E6DDD1] bg-[#FAF8F5]"
            }`}
          >
            <span className="font-bold">نطاق الوصول للدور المختار: </span>
            <span className={mutedText}>{roleDef.scopePolicyAr}</span>
          </div>

          {/* Dynamic Mandatory Binding: Station Worker -> 1 of 5 Canonical Stations */}
          {roleDef.requiresStation && (
            <div className="rounded-xl border border-orange-300 bg-orange-50/70 p-3.5 dark:border-orange-500/40 dark:bg-orange-950/30">
              <div className="flex items-center gap-2 text-xs font-bold text-orange-950 dark:text-orange-200">
                <Factory className="h-4 w-4" />
                <span>محطة العمل الفعالة (إلزامي لعامل المحطة — محطة واحدة فقط) *</span>
              </div>
              <p className="mt-1 text-[11px] text-orange-900/80 dark:text-orange-200/80">
                يمكن ربط عدة عمال بالمحطة نفسها، لكن لكل عامل تعيين تشغيلي فعال واحد فقط. نقل العامل لا يغيّر المحطة في عملياته التاريخية السابقة.
              </p>
              <select
                aria-label="محطة العمل"
                value={stationCode}
                onChange={(e) => setStationCode(e.target.value)}
                className={`mt-2.5 w-full rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
              >
                <option value="">— اختر محطة عمل من المحطات الخمس المعتمدة —</option>
                {stations.map((st) => (
                  <option key={st.stationId} value={st.stationCode}>
                    {st.sequence}. {st.stationNameAr} ({st.stationCode}) —{" "}
                    {st.assignedWorkersCount} عامل مسند · المرجع {st.expectedDurationMinutes} د
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Dynamic Mandatory Binding: Distributor */}
          {roleDef.requiresDistributor && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 dark:border-amber-500/40 dark:bg-amber-950/30 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-950 dark:text-amber-200">
                <Building2 className="h-4 w-4" />
                <span>حساب الموزع التجاري المرتبط (إلزامي لدور الموزع) *</span>
              </div>
              <input
                type="text"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="ابحث عن موزع بالاسم أو المعرف أو المدينة..."
                className={`w-full rounded-xl border px-3 py-1.5 text-xs ${inputBg}`}
              />
              <select
                aria-label="حساب الموزع"
                value={distributorId}
                onChange={(e) => setDistributorId(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
              >
                <option value="">— اختر حساب موزع تجاري صالح —</option>
                {distributors.map((d) => (
                  <option key={d.accountId} value={d.accountId}>
                    {d.displayName} ({d.accountId}) — {d.city} · {d.linkedUsersCount} مستخدم مرتبط
                  </option>
                ))}
              </select>
              {distributorId && (
                <div className="text-[11px] text-amber-950/85 dark:text-amber-200/85">
                  {
                    commercialAccounts.find((a) => a.accountId === distributorId)
                      ?.billingResponsibilityAr
                  }
                </div>
              )}
            </div>
          )}

          {/* Dynamic Mandatory Binding: Customer */}
          {roleDef.requiresCustomer && (
            <div className="rounded-xl border border-sky-300 bg-sky-50/70 p-3.5 dark:border-sky-500/40 dark:bg-sky-950/30 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-950 dark:text-sky-200">
                <Building2 className="h-4 w-4" />
                <span>حساب العميل المرتبط (إلزامي لدور العميل) *</span>
              </div>
              <input
                type="text"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="ابحث عن العميل بالاسم أو المعرف أو المدينة..."
                className={`w-full rounded-xl border px-3 py-1.5 text-xs ${inputBg}`}
              />
              <select
                aria-label="حساب العميل"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
              >
                <option value="">— اختر حساب عميل تجاري صالح —</option>
                {customers.map((c) => (
                  <option key={c.accountId} value={c.accountId}>
                    {c.displayName} ({c.accountId}) — {c.city} · {c.linkedUsersCount} مستخدم
                  </option>
                ))}
              </select>
              {customerId && (
                <div className="text-[11px] text-sky-950/85 dark:text-sky-200/85">
                  {
                    commercialAccounts.find((a) => a.accountId === customerId)
                      ?.billingResponsibilityAr
                  }
                </div>
              )}
            </div>
          )}

          {/* Sales Rep optional scope code */}
          {roleId === "sales_rep" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold">
                  معرف نطاق المندوب (اختياري)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={salesScopeId}
                  onChange={(e) => setSalesScopeId(e.target.value)}
                  placeholder="مثال: SALES-RIYADH-02"
                  className={`w-full rounded-xl border px-3 py-2 font-mono text-xs ${inputBg}`}
                />
              </div>
              <div className="flex items-center rounded-xl border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
                مندوب المبيعات يسجّل الدفعات المعلقة لطلباته فقط ولا يملك صلاحية تأكيد استلامها (فصل الواجبات).
              </div>
            </div>
          )}

          {/* Role Change Impact Diff Panel (Sections 17, 18, 30) */}
          {roleChanged && roleImpact && (
            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                roleImpact.blockedByLastAdmin
                  ? "border-rose-400 bg-rose-50 dark:border-rose-500/50 dark:bg-rose-950/40"
                  : "border-indigo-300 bg-indigo-50/70 dark:border-indigo-500/40 dark:bg-indigo-950/30"
              }`}
              data-testid="role-change-impact-panel"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <ShieldAlert className="h-4 w-4 text-indigo-700 dark:text-indigo-300" />
                  <span>
                    مقارنة أثر تغيير الدور: {roleImpact.fromRoleNameAr} ←{" "}
                    {roleImpact.toRoleNameAr}
                  </span>
                </div>
              </div>

              {roleImpact.blockedByLastAdmin && (
                <div className="rounded-xl border border-rose-400 bg-rose-100/90 p-3 text-xs font-bold text-rose-950 dark:bg-rose-950 dark:text-rose-200">
                  ⛔ {roleImpact.blockedReasonAr}
                </div>
              )}

              {roleImpact.bindingWarningsAr.length > 0 && (
                <ul className="space-y-1 text-[11px] font-medium text-amber-950 dark:text-amber-200">
                  {roleImpact.bindingWarningsAr.map((w) => (
                    <li key={w} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-[11px]">
                <div className="rounded-xl border border-emerald-300/70 bg-white/80 p-2.5 dark:border-emerald-500/30 dark:bg-black/20">
                  <div className="font-bold text-emerald-800 dark:text-emerald-300">
                    صلاحيات ستُضاف ({roleImpact.addedPermissions.length})
                  </div>
                  {roleImpact.addedPermissions.length === 0 ? (
                    <p className={`mt-1 ${mutedText}`}>لا توجد صلاحيات مضافة.</p>
                  ) : (
                    <ul className="mt-1 space-y-0.5">
                      {roleImpact.addedPermissions.slice(0, 6).map((p) => (
                        <li key={p.permissionId}>+ {p.nameAr}</li>
                      ))}
                      {roleImpact.addedPermissions.length > 6 && (
                        <li className={mutedText}>
                          +{roleImpact.addedPermissions.length - 6} صلاحيات أخرى
                        </li>
                      )}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-rose-300/70 bg-white/80 p-2.5 dark:border-rose-500/30 dark:bg-black/20">
                  <div className="font-bold text-rose-800 dark:text-rose-300">
                    صلاحيات ستُفقد ({roleImpact.removedPermissions.length})
                  </div>
                  {roleImpact.removedPermissions.length === 0 ? (
                    <p className={`mt-1 ${mutedText}`}>لا توجد صلاحيات مفقودة.</p>
                  ) : (
                    <ul className="mt-1 space-y-0.5">
                      {roleImpact.removedPermissions.slice(0, 6).map((p) => (
                        <li key={p.permissionId}>− {p.nameAr}</li>
                      ))}
                      {roleImpact.removedPermissions.length > 6 && (
                        <li className={mutedText}>
                          +{roleImpact.removedPermissions.length - 6} صلاحيات أخرى
                        </li>
                      )}
                    </ul>
                  )}
                </div>
              </div>

              {!roleImpact.blockedByLastAdmin && (
                <label className="flex items-start gap-2 pt-1 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmRoleChange}
                    onChange={(e) => setConfirmRoleChange(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[#0E6B4E]"
                  />
                  <span>
                    أؤكد مراجعة فروق الصلاحيات وإعادة تقييم نطاق البيانات والارتباطات لهذا التغيير الحساس.
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Optional Email, Change Reason & Admin Notes */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold">
                البريد الإلكتروني (اختياري)
              </label>
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@sindean.sa"
                className={`w-full rounded-xl border px-3 py-2 font-mono text-xs ${inputBg}`}
              />
            </div>

            {mode === "edit" ? (
              <div>
                <label className="mb-1 block text-xs font-bold">
                  سبب التعديل أو النقل التشغيلي
                </label>
                <input
                  type="text"
                  value={changeReasonAr}
                  onChange={(e) => setChangeReasonAr(e.target.value)}
                  placeholder="مثال: نقل تشغيلي لتغطية ضغط التغليف"
                  className={`w-full rounded-xl border px-3 py-2 text-xs ${inputBg}`}
                />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs font-bold">
                  حالة التفعيل الأولية
                </label>
                <div
                  className={`flex h-[34px] items-center gap-2 rounded-xl border px-3 text-xs ${inputBg}`}
                >
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  <span className="font-semibold">
                    بانتظار التفعيل (mustChangePassword = true)
                  </span>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold">
              ملاحظات إدارية اختيارية
            </label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="ملاحظات إدارية داخلية (لا تكتب هنا كلمات مرور أو بيانات سرية)..."
              className={`w-full rounded-xl border px-3 py-2 text-xs ${inputBg}`}
            />
          </div>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-inherit pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className={`rounded-xl border px-4 py-2 text-xs font-semibold ${
                darkMode
                  ? "border-[#3A322B] hover:bg-[#2A241F]"
                  : "border-[#DDD2C3] hover:bg-[#F5EFE6]"
              }`}
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={busy || Boolean(roleImpact?.blockedByLastAdmin)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#0B563F] disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {busy
                  ? "جاري الحفظ..."
                  : mode === "create"
                    ? "إنشاء الحساب وإصدار كلمة مؤقتة"
                    : "حفظ التغييرات وتوثيقها"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// ONE-TIME TEMPORARY PASSWORD MODAL (Wiped from state immediately on close!)
// ============================================================================

interface OneTimeTempPasswordModalProps {
  open: boolean;
  titleAr: string;
  tempPassword: string | null;
  warningAr: string;
  darkMode: boolean;
  onCloseAndClear: () => void;
}

export function OneTimeTempPasswordModal({
  open,
  titleAr,
  tempPassword,
  warningAr,
  darkMode,
  onCloseAndClear,
}: OneTimeTempPasswordModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [tempPassword, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseAndClear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onCloseAndClear]);

  if (!open || !tempPassword) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="كلمة المرور المؤقتة لمرة واحدة"
      data-testid="one-time-temp-password-modal"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl ${
          darkMode
            ? "border-[#3A322B] bg-[#1E1A17] text-[#F5EFE6]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold">{titleAr}</h3>
            <p className="mt-0.5 text-xs font-bold text-[#B87A3D]">
              كلمة المرور المؤقتة — عرض لمرة واحدة فقط
            </p>
          </div>
        </div>

        <div
          className={`mt-4 flex items-center justify-between gap-2 rounded-xl border p-3.5 ${
            darkMode
              ? "border-amber-500/40 bg-[#14110F]"
              : "border-amber-300 bg-[#FAF6EE]"
          }`}
        >
          <code
            dir="ltr"
            data-testid="one-time-temp-password-value"
            className="font-mono text-base font-bold tracking-wider text-[#0E6B4E] dark:text-emerald-300 select-all"
          >
            {tempPassword}
          </code>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#0E6B4E] bg-[#0E6B4E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B563F]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>نسخ</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>تنبيه أمني:</strong> {warningAr}
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onCloseAndClear}
            className="rounded-xl bg-[#171412] px-5 py-2 text-xs font-bold text-white hover:opacity-90 dark:bg-[#0E6B4E]"
          >
            إغلاق ومسح القيمة من الشاشة
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// SENSITIVE CONFIRMATION MODALS (Reset Password, Disable, Reactivate, Revoke All)
// ============================================================================

export function ResetPasswordConfirmModal({
  user,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  user: IamUserDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    targetUserId: string;
    reasonAr: string;
    confirmSensitiveAdminReset: boolean;
    idempotencyKey: string;
  }) => Promise<void>;
}) {
  const [reasonAr, setReasonAr] = useState("");
  const [confirmAdmin, setConfirmAdmin] = useState(false);
  const [idemKey, setIdemKey] = useState("");

  useEffect(() => {
    if (!user) return;
    setReasonAr("");
    setConfirmAdmin(false);
    setIdemKey(`rst-${user.userId}-${Date.now()}`);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user, busy, onClose]);

  if (!user) return null;

  const isTargetAdmin = roleHasAdminManagement(user.roleId);
  const isDisabled = user.status === "disabled";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="تأكيد إعادة تعيين كلمة المرور"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${
          darkMode
            ? "border-[#3A322B] bg-[#1E1A17] text-[#F5EFE6]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold">
                تأكيد إعادة تعيين كلمة المرور
              </h3>
              <p className="text-xs opacity-75">
                إجراء أمني حساس يُسجل في سجل التدقيق دون حفظ القيمة المؤقتة.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-5 w-5 opacity-70" />
          </button>
        </div>

        <div
          className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
            darkMode
              ? "border-[#3A322B] bg-[#26211D]"
              : "border-[#E6DDD1] bg-[#FAF8F5]"
          }`}
        >
          <div className="flex justify-between">
            <span className="opacity-70">المستخدم:</span>
            <span className="font-bold">
              {user.fullName} ({user.userId})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="opacity-70">الدور:</span>
            <span className="font-semibold">{user.roleNameAr}</span>
          </div>
          <div className="flex justify-between">
            <span className="opacity-70">رقم الجوال:</span>
            <span className="font-mono" dir="ltr">
              {user.maskedMobile}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="opacity-70">الأثر:</span>
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              إلغاء أي كلمة مؤقتة سابقة وإلزام التغيير عند أول دخول
            </span>
          </div>
        </div>

        {isDisabled && (
          <div className="rounded-xl border border-rose-400 bg-rose-50 p-3 text-xs font-bold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            لا يمكن إعادة تعيين كلمة المرور لحساب معطل. أعد تفعيل الحساب أولاً.
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-bold">
            سبب إعادة التعيين (اختياري)
          </label>
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            placeholder="مثال: طلب المستخدم استعادة الدخول بعد نسيان كلمة المرور"
            className={`w-full rounded-xl border px-3 py-2 text-xs ${
              darkMode
                ? "border-[#3A322B] bg-[#14110F]"
                : "border-[#DDD2C3] bg-[#FAF8F5]"
            }`}
          />
        </div>

        {isTargetAdmin && (
          <label className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50/80 p-3 text-xs font-semibold text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmAdmin}
              onChange={(e) => setConfirmAdmin(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-rose-600"
            />
            <span>
              تحقق إضافي لحساب إداري حساس: أؤكد صلاحيتي لإعادة تعيين كلمة مرور حساب يحمل صلاحيات مدير مصنع.
            </span>
          </label>
        )}

        <p className="text-[11px] opacity-75">
          ملاحظة: لا يتم إرسال كلمة المرور عبر SMS أو بريد إلكتروني؛ ستُعرض القيمة المؤقتة لمرة واحدة فقط بعد التأكيد.
        </p>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-inherit px-4 py-2 text-xs font-semibold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy || isDisabled || (isTargetAdmin && !confirmAdmin)}
            onClick={() =>
              onConfirm({
                targetUserId: user.userId,
                reasonAr,
                confirmSensitiveAdminReset: confirmAdmin,
                idempotencyKey: idemKey,
              })
            }
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
          >
            {busy ? "جاري التنفيذ..." : "تأكيد وإصدار كلمة مؤقتة"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DisableUserModal({
  user,
  allUsers,
  actingUserId,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  user: IamUserDto | null;
  allUsers: IamUserDto[];
  actingUserId: string;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    targetUserId: string;
    reasonCode: DisableReasonCode;
    reasonDetailsAr: string;
    idempotencyKey: string;
  }) => Promise<void>;
}) {
  const [reasonCode, setReasonCode] = useState<DisableReasonCode | "">("");
  const [reasonDetailsAr, setReasonDetailsAr] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [idemKey, setIdemKey] = useState("");

  useEffect(() => {
    if (!user) return;
    setReasonCode("");
    setReasonDetailsAr("");
    setLocalError(null);
    setIdemKey(`dis-${user.userId}-${Date.now()}`);
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user, busy, onClose]);

  if (!user) return null;

  const guard = checkLastAdminProtection({
    users: allUsers.map((u) => ({
      userId: u.userId,
      roleId: u.roleId,
      status: u.status,
    })),
    targetUserId: user.userId,
    operation: "DISABLE",
    actingUserId,
  });

  const handleConfirm = async () => {
    if (busy || guard.blocked) return;
    if (!reasonCode) {
      setLocalError("سبب تعطيل الحساب إلزامي ولا يمكن تنفيذ الإجراء بدونه.");
      return;
    }
    if (reasonCode === "OTHER" && reasonDetailsAr.trim().length < 3) {
      setLocalError("يرجى كتابة توضيح لسبب التعطيل عند اختيار «سبب آخر».");
      return;
    }
    setLocalError(null);
    await onConfirm({
      targetUserId: user.userId,
      reasonCode,
      reasonDetailsAr: reasonDetailsAr.trim(),
      idempotencyKey: idemKey,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="تعطيل حساب مستخدم"
      data-testid="disable-user-modal"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${
          darkMode
            ? "border-[#3A322B] bg-[#1E1A17] text-[#F5EFE6]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-700 dark:text-rose-300">
              <Power className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold">
                تعطيل الحساب (دون حذف السجلات التاريخية)
              </h3>
              <p className="text-xs opacity-75">
                سيبقى الحساب محفوظاً في الدليل بحالة «معطل» مع الاحتفاظ بكامل طلباته وعملياته.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-5 w-5 opacity-70" />
          </button>
        </div>

        <div
          className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${
            darkMode
              ? "border-[#3A322B] bg-[#26211D]"
              : "border-[#E6DDD1] bg-[#FAF8F5]"
          }`}
        >
          <div className="flex justify-between">
            <span className="opacity-70">المستخدم:</span>
            <span className="font-bold">
              {user.fullName} ({user.userId})
            </span>
          </div>
          <div className="flex justify-between">
            <span className="opacity-70">الدور والارتباط:</span>
            <span className="font-semibold">
              {user.roleNameAr}
              {user.assignedStationNameAr
                ? ` · محطة ${user.assignedStationNameAr}`
                : user.linkedDistributorNameAr
                  ? ` · ${user.linkedDistributorNameAr}`
                  : user.linkedCustomerNameAr
                    ? ` · ${user.linkedCustomerNameAr}`
                    : ""}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="opacity-70">الجلسات التجريبية النشطة التي ستُبطل:</span>
            <span className="font-mono font-bold text-rose-600 dark:text-rose-400" dir="ltr">
              {user.activeSessionsCount}
            </span>
          </div>
        </div>

        {guard.blocked && (
          <div
            role="alert"
            data-testid="last-admin-block-alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500 bg-rose-50 p-3.5 text-xs font-bold text-rose-950 dark:bg-rose-950/70 dark:text-rose-200"
          >
            <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{guard.messageAr}</span>
          </div>
        )}

        {localError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-400 bg-rose-50 p-2.5 text-xs font-semibold text-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {localError}
          </div>
        )}

        {!guard.blocked && (
          <>
            <div>
              <label className="mb-1 block text-xs font-bold">
                سبب التعطيل الإلزامي <span className="text-rose-600">*</span>
              </label>
              <select
                aria-label="سبب التعطيل"
                value={reasonCode}
                onChange={(e) =>
                  setReasonCode(e.target.value as DisableReasonCode | "")
                }
                className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold ${
                  darkMode
                    ? "border-[#3A322B] bg-[#14110F]"
                    : "border-[#DDD2C3] bg-[#FAF8F5]"
                }`}
              >
                <option value="">— اختر سبب التعطيل —</option>
                {IAM_DISABLE_REASONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold">
                توضيح السبب {reasonCode === "OTHER" && <span className="text-rose-600">*</span>}
              </label>
              <textarea
                rows={2}
                value={reasonDetailsAr}
                onChange={(e) => setReasonDetailsAr(e.target.value)}
                placeholder={
                  reasonCode === "OTHER"
                    ? "اكتب التوضيح الإلزامي لسبب التعطيل..."
                    : "تفاصيل إضافية توثق في سجل التدقيق (اختياري)..."
                }
                className={`w-full rounded-xl border px-3 py-2 text-xs ${
                  darkMode
                    ? "border-[#3A322B] bg-[#14110F]"
                    : "border-[#DDD2C3] bg-[#FAF8F5]"
                }`}
              />
            </div>
          </>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-inherit px-4 py-2 text-xs font-semibold"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={busy || guard.blocked}
            onClick={handleConfirm}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-45"
          >
            {busy ? "جاري التعطيل..." : "تأكيد تعطيل الحساب وإبطال الجلسات"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReactivateUserModal({
  user,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  user: IamUserDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    targetUserId: string;
    reasonAr: string;
    requirePasswordChange: boolean;
    idempotencyKey: string;
  }) => Promise<void>;
}) {
  const [reasonAr, setReasonAr] = useState("");
  const [requireChange, setRequireChange] = useState(true);
  const [idemKey, setIdemKey] = useState("");

  useEffect(() => {
    if (!user) return;
    setReasonAr("");
    setRequireChange(true);
    setIdemKey(`rea-${user.userId}-${Date.now()}`);
  }, [user]);

  if (!user) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="إعادة تفعيل الحساب"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${
          darkMode
            ? "border-[#3A322B] bg-[#1E1A17] text-[#F5EFE6]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold">
                إعادة تفعيل الحساب: {user.fullName}
              </h3>
              <p className="text-xs opacity-75">
                لن تُستعاد الجلسات المبطلة السابقة؛ سيتطلب الحساب تسجيل دخول جديد.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-5 w-5 opacity-70" />
          </button>
        </div>

        <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200 space-y-1">
          <div>
            <strong>الدور والارتباط:</strong> {user.roleNameAr} ({user.scopeSummaryAr})
          </div>
          {user.disabledReasonAr && (
            <div>
              <strong>سبب التعطيل السابق (يبقى بسجل التدقيق):</strong>{" "}
              {user.disabledReasonAr}
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={requireChange}
            onChange={(e) => setRequireChange(e.target.checked)}
            className="h-4 w-4 accent-[#0E6B4E]"
          />
          <span>إلزام المستخدم بتغيير كلمة المرور عند تسجيل الدخول القادم (موصى به)</span>
        </label>

        <div>
          <label className="mb-1 block text-xs font-bold">سبب إعادة التفعيل</label>
          <input
            type="text"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            placeholder="مثال: عودة الموظف من الإجازة / انتهاء الانتداب"
            className={`w-full rounded-xl border px-3 py-2 text-xs ${
              darkMode
                ? "border-[#3A322B] bg-[#14110F]"
                : "border-[#DDD2C3] bg-[#FAF8F5]"
            }`}
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-inherit px-4 py-2 text-xs font-semibold"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              onConfirm({
                targetUserId: user.userId,
                reasonAr,
                requirePasswordChange: requireChange,
                idempotencyKey: idemKey,
              })
            }
            className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B563F] disabled:opacity-50"
          >
            {busy ? "جاري التفعيل..." : "تأكيد إعادة التفعيل"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function RevokeAllSessionsModal({
  user,
  darkMode,
  busy,
  onClose,
  onConfirm,
}: {
  user: IamUserDto | null;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    targetUserId: string;
    reasonAr: string;
    idempotencyKey: string;
  }) => Promise<void>;
}) {
  const [reasonAr, setReasonAr] = useState("");
  const [idemKey, setIdemKey] = useState("");

  useEffect(() => {
    if (!user) return;
    setReasonAr("");
    setIdemKey(`rev-${user.userId}-${Date.now()}`);
  }, [user]);

  if (!user) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="إنهاء جميع الجلسات"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-4 ${
          darkMode
            ? "border-[#3A322B] bg-[#1E1A17] text-[#F5EFE6]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <LogOut className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold">
                إنهاء جميع الجلسات التجريبية: {user.fullName}
              </h3>
              <p className="text-xs opacity-75">
                إجراء أمني مستقل يُبقي الحساب ودوره دون تغيير ويُلزم بتسجيل دخول جديد.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-5 w-5 opacity-70" />
          </button>
        </div>

        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
          عدد الجلسات التجريبية النشطة التي ستُبطل:{" "}
          <strong className="font-mono" dir="ltr">
            {user.activeSessionsCount}
          </strong>
          . لن تُنشأ جلسات بديلة تلقائياً.
        </div>

        {user.activeSessionsCount === 0 ? (
          <div className="rounded-xl border border-stone-300 bg-stone-100 p-3 text-xs text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
            لا توجد جلسات تجريبية نشطة حالياً لهذا المستخدم — لن يتم تسجيل إبطال مكرر.
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-bold">
              سبب إنهاء الجلسات (اختياري)
            </label>
            <input
              type="text"
              value={reasonAr}
              onChange={(e) => setReasonAr(e.target.value)}
              placeholder="مثال: اشتباه جلسة مفتوحة على جهاز مشترك"
              className={`w-full rounded-xl border px-3 py-2 text-xs ${
                darkMode
                  ? "border-[#3A322B] bg-[#14110F]"
                  : "border-[#DDD2C3] bg-[#FAF8F5]"
              }`}
            />
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-inherit px-4 py-2 text-xs font-semibold"
          >
            إغلاق
          </button>
          <button
            type="button"
            disabled={busy || user.activeSessionsCount === 0}
            onClick={() =>
              onConfirm({
                targetUserId: user.userId,
                reasonAr,
                idempotencyKey: idemKey,
              })
            }
            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-45"
          >
            {busy ? "جاري الإبطال..." : "تأكيد إنهاء جميع الجلسات"}
          </button>
        </div>
      </div>
    </div>
  );
}
