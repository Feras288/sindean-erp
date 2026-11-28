"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Factory,
  History,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  Pencil,
  Power,
  Shield,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { IAM_ROLES, IAM_USER_STATUS_META } from "@/domain/users/config";
import {
  formatRiyadhLastLogin,
  getUserInitials,
} from "@/domain/users/engine";
import type {
  IamAuditEventDto,
  IamHistoricalRecordRef,
  IamRoleKey,
  IamUserDto,
  IamWorkspacePermissions,
} from "@/domain/users/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";

interface UserDetailsDrawerProps {
  user: IamUserDto | null;
  auditEvents: IamAuditEventDto[];
  historicalRecords: IamHistoricalRecordRef[];
  permissions: IamWorkspacePermissions;
  nowMs: number;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onEdit: (user: IamUserDto) => void;
  onResetPassword: (user: IamUserDto) => void;
  onSimulateActivation: (user: IamUserDto) => void;
  onDisable: (user: IamUserDto) => void;
  onReactivate: (user: IamUserDto) => void;
  onRevokeSingleSession: (sessionId: string) => void;
  onRevokeAllSessions: (user: IamUserDto) => void;
  onInspectRolePermissions: (roleId: IamRoleKey) => void;
}

export function UserDetailsDrawer({
  user,
  auditEvents,
  historicalRecords,
  permissions,
  nowMs,
  darkMode,
  busy,
  onClose,
  onEdit,
  onResetPassword,
  onSimulateActivation,
  onDisable,
  onReactivate,
  onRevokeSingleSession,
  onRevokeAllSessions,
  onInspectRolePermissions,
}: UserDetailsDrawerProps) {
  const [revealMobile, setRevealMobile] = useState(false);

  useEffect(() => {
    setRevealMobile(false);
  }, [user?.userId]);

  useEffect(() => {
    if (!user) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [user, onClose]);

  if (!user) return null;

  const roleDef = IAM_ROLES[user.roleId];
  const statusMeta = IAM_USER_STATUS_META[user.status];
  const userAudit = auditEvents
    .filter((a) => a.targetUserId === user.userId)
    .slice(0, 12);
  const userHistory = historicalRecords.filter((h) => h.userId === user.userId);

  const drawerBg = darkMode
    ? "bg-[#1A1614] border-[#332C26] text-[#F5EFE6]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const sectionBg = darkMode
    ? "bg-[#231E1B] border-[#352E28]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`تفاصيل المستخدم ${user.fullName}`}
      data-testid="user-details-drawer"
    >
      <div
        className="flex-1"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`flex h-full w-full max-w-2xl flex-col border-r shadow-2xl ${drawerBg}`}
      >
        {/* Top Identity Header */}
        <div className="flex items-start justify-between gap-3 border-b border-inherit px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#0E6B4E] font-display text-base font-bold text-white shadow-sm">
              {getUserInitials(user.fullName)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold">{user.fullName}</h2>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    darkMode ? statusMeta.darkBadgeClass : statusMeta.badgeClass
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                  {statusMeta.labelAr}
                </span>
                {user.isProtectedLastAdmin && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-900">
                    <ShieldCheck className="h-3 w-3" />
                    آخر مدير نشط (محمي)
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span
                  className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                  dir="ltr"
                >
                  {user.userId}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    darkMode ? roleDef.darkBadgeClass : roleDef.badgeClass
                  }`}
                >
                  {user.roleNameAr}
                </span>
                <span className={`text-[11px] ${mutedText}`}>
                  {user.accountType === "EXTERNAL" ? "مستخدم خارجي" : "مستخدم داخلي"}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 opacity-75 hover:opacity-100"
            aria-label="إغلاق الدرج"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* 1. Identity & Access Status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className={`rounded-2xl border p-3.5 space-y-2 text-xs ${sectionBg}`}>
              <div className="font-bold text-[#0E6B4E] dark:text-emerald-400">
                الهوية وبيانات الدخول
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>رقم الجوال:</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-semibold" dir="ltr">
                    {revealMobile ? user.mobile : user.maskedMobile}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRevealMobile((p) => !p)}
                    className="rounded p-1 opacity-75 hover:opacity-100"
                    title={revealMobile ? "إخفاء الرقم" : "إظهار الرقم كاملاً"}
                  >
                    {revealMobile ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
              {user.email && (
                <div className="flex items-center justify-between gap-2">
                  <span className={mutedText}>البريد:</span>
                  <span className="font-mono text-[11px]" dir="ltr">
                    {user.email}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>تاريخ الإنشاء:</span>
                <span>{formatRiyadhDateTime(user.createdAt)}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>آخر دخول:</span>
                <span className="font-semibold">
                  {formatRiyadhLastLogin(user.lastLoginAt, nowMs)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>أُنشئ بواسطة:</span>
                <span>{user.createdBy}</span>
              </div>
            </div>

            <div className={`rounded-2xl border p-3.5 space-y-2 text-xs ${sectionBg}`}>
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0E6B4E] dark:text-emerald-400">
                  حالة الوصول والأمان
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-75">
                  <Lock className="h-3 w-3" />
                  كلمة المرور غير قابلة للعرض
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>يتطلب تغيير كلمة المرور:</span>
                <span
                  className={`font-bold ${
                    user.mustChangePassword
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-emerald-700 dark:text-emerald-400"
                  }`}
                >
                  {user.mustChangePassword ? "نعم (عند أول دخول)" : "لا"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>الجلسات التجريبية النشطة:</span>
                <span className="font-mono font-bold" dir="ltr">
                  {user.activeSessionsCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>آخر تغيير للدور:</span>
                <span>
                  {user.lastRoleChangeAt
                    ? formatRiyadhDateTime(user.lastRoleChangeAt)
                    : "لا يوجد"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className={mutedText}>آخر إعادة تعيين كلمة مرور:</span>
                <span>
                  {user.lastPasswordResetAt
                    ? formatRiyadhDateTime(user.lastPasswordResetAt)
                    : "لا يوجد"}
                </span>
              </div>
              {permissions.canManageUsers &&
                user.status !== "disabled" &&
                (user.status === "pending_activation" || user.mustChangePassword) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSimulateActivation(user)}
                    className="mt-1 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>محاكاة اكتمال تفعيل الحساب وتغيير كلمة المرور</span>
                  </button>
                )}
            </div>
          </div>

          {/* Disabled Banner when disabled */}
          {user.status === "disabled" && (
            <div className="rounded-2xl border border-rose-300 bg-rose-50/80 p-3.5 text-xs text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200 space-y-1">
              <div className="font-bold">الحساب معطل حالياً (ممنوع من تسجيل الدخول)</div>
              <div>
                <strong>سبب التعطيل:</strong> {user.disabledReasonAr ?? "غير محدد"}
              </div>
              <div>
                <strong>نُفذ بواسطة:</strong> {user.disabledBy ?? "—"} ·{" "}
                {user.disabledAt ? formatRiyadhDateTime(user.disabledAt) : "—"}
              </div>
            </div>
          )}

          {/* 2. Bindings & Access Scope */}
          <div className={`rounded-2xl border p-4 space-y-2.5 text-xs ${sectionBg}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                {user.roleId === "station_worker" ? (
                  <Factory className="h-4 w-4 text-orange-600" />
                ) : user.accountType === "EXTERNAL" ? (
                  <Building2 className="h-4 w-4 text-amber-600" />
                ) : (
                  <Shield className="h-4 w-4 text-[#0E6B4E]" />
                )}
                <span>الارتباطات ونطاق الوصول الفعلي</span>
              </div>
              <button
                type="button"
                onClick={() => onInspectRolePermissions(user.roleId)}
                className="text-[11px] font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
              >
                عرض صلاحيات الدور في المصفوفة ←
              </button>
            </div>
            <p className="font-semibold">{user.scopeSummaryAr}</p>
            {user.accountType === "EXTERNAL" && (
              <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                فصل الالتزام المالي (الشاشة 15): ربط المستخدم بحساب{" "}
                {user.roleId === "distributor" ? "الموزع" : "العميل"} يحدد نطاق
                عرض البوابة الخارجية (20-portal)، بينما تعتمد كشوف الحساب دائماً على{" "}
                <span className="font-mono font-bold" dir="ltr">
                  billingPartyId
                </span>{" "}
                المحدد في الطلب التجاري دون تكرار الذمم.
              </p>
            )}

            {user.bindings.length > 0 && (
              <div className="pt-1 space-y-1.5">
                <div className={`text-[11px] font-bold ${mutedText}`}>
                  سجل الارتباطات (الحالي والتاريخي):
                </div>
                {user.bindings.map((b) => (
                  <div
                    key={b.bindingId}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                      darkMode ? "border-[#352E28] bg-[#1A1614]" : "border-[#E6DDD1] bg-white"
                    }`}
                  >
                    <div>
                      <span className="font-bold">{b.entityNameAr}</span>{" "}
                      <span className="font-mono text-[10px] opacity-70" dir="ltr">
                        ({b.entityCode})
                      </span>
                      {b.changeReasonAr && (
                        <div className={`text-[10px] ${mutedText}`}>
                          {b.changeReasonAr}
                        </div>
                      )}
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        b.isCurrent
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-400"
                      }`}
                    >
                      {b.isCurrent ? "تعيين فعال" : "تاريخي محفوظ"}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {user.notesAr && (
              <div className={`pt-1 text-[11px] ${mutedText}`}>
                <strong>ملاحظات إدارية: </strong>
                {user.notesAr}
              </div>
            )}
          </div>

          {/* 3. User Simulated Sessions */}
          <div className={`rounded-2xl border p-4 space-y-3 text-xs ${sectionBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                <Laptop className="h-4 w-4 text-[#0E6B4E]" />
                <span>
                  الجلسات التجريبية المرتبطة بالحساب ({user.activeSessionsCount} نشطة)
                </span>
              </div>
              {permissions.canRevokeSessions && user.activeSessionsCount > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRevokeAllSessions(user)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>إنهاء جميع الجلسات</span>
                </button>
              )}
            </div>

            {user.sessions.length === 0 ? (
              <p className={`text-xs ${mutedText}`}>
                لا توجد جلسات نشطة في بيانات المحاكاة.
              </p>
            ) : (
              <div className="space-y-2">
                {user.sessions.map((s) => (
                  <div
                    key={s.sessionId}
                    className={`rounded-xl border p-3 ${
                      darkMode ? "border-[#352E28] bg-[#1A1614]" : "border-[#E6DDD1] bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold">{s.deviceLabelAr}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              s.status === "active"
                                ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                                : s.status === "revoked"
                                  ? "bg-rose-500/15 text-rose-800 dark:text-rose-300"
                                  : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-400"
                            }`}
                          >
                            {s.status === "active"
                              ? "نشطة (محاكاة)"
                              : s.status === "revoked"
                                ? "مبطلة"
                                : "منتهية"}
                          </span>
                        </div>
                        <div className={`mt-1 text-[11px] ${mutedText}`}>
                          {s.clientSummaryAr} ·{" "}
                          <span className="font-mono" dir="ltr">
                            {s.sessionId}
                          </span>
                        </div>
                        <div className={`mt-1 flex flex-wrap gap-3 text-[11px] ${mutedText}`}>
                          <span>بدأت: {formatRiyadhDateTime(s.createdAt)}</span>
                          <span>آخر نشاط: {formatRiyadhDateTime(s.lastActivityAt)}</span>
                        </div>
                        {s.revokedAt && (
                          <div className="mt-1 text-[11px] text-rose-700 dark:text-rose-300">
                            أُبطلت في {formatRiyadhDateTime(s.revokedAt)} بواسطة{" "}
                            {s.revokedBy ?? "الإدارة"}
                            {s.revocationReasonAr ? ` — ${s.revocationReasonAr}` : ""}
                          </div>
                        )}
                      </div>
                      {permissions.canRevokeSessions && s.status === "active" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRevokeSingleSession(s.sessionId)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                        >
                          إبطال الجلسة
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 4. Preserved Historical Factory Records */}
          {userHistory.length > 0 && (
            <div className={`rounded-2xl border p-4 space-y-2 text-xs ${sectionBg}`}>
              <div className="flex items-center gap-2 font-bold">
                <Activity className="h-4 w-4 text-[#B87A3D]" />
                <span>سجلات تشغيلية ومالية تاريخية محفوظة (لا تتأثر بالتعطيل أو النقل)</span>
              </div>
              <div className="space-y-1.5">
                {userHistory.map((h) => (
                  <div
                    key={h.recordId}
                    className={`rounded-xl border p-2.5 ${
                      darkMode ? "border-[#352E28] bg-[#1A1614]" : "border-[#E6DDD1] bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{h.domainAr}</span>
                      <span className="font-mono text-[10px] opacity-70" dir="ltr">
                        {h.stationOrRef}
                      </span>
                    </div>
                    <p className={`mt-0.5 text-[11px] ${mutedText}`}>{h.summaryAr}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Recent Administrative Audit Trail for this User */}
          <div className={`rounded-2xl border p-4 space-y-2.5 text-xs ${sectionBg}`}>
            <div className="flex items-center gap-2 font-bold">
              <History className="h-4 w-4 text-[#0E6B4E]" />
              <span>أحدث الأحداث الإدارية للحساب ({userAudit.length})</span>
            </div>
            {userAudit.length === 0 ? (
              <p className={mutedText}>لا توجد أحداث إدارية مسجلة لهذا الحساب بعد.</p>
            ) : (
              <div className="space-y-2">
                {userAudit.map((ev) => (
                  <div
                    key={ev.eventId}
                    className={`rounded-xl border p-2.5 ${
                      darkMode ? "border-[#352E28] bg-[#1A1614]" : "border-[#E6DDD1] bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold">{ev.actionLabelAr}</span>
                      <span className={`inline-flex items-center gap-1 text-[10px] ${mutedText}`}>
                        <Clock className="h-3 w-3" />
                        {formatRiyadhDateTime(ev.occurredAt)}
                      </span>
                    </div>
                    {(ev.previousValueAr || ev.nextValueAr) && (
                      <div className="mt-1 text-[11px]">
                        {ev.previousValueAr && (
                          <span className={mutedText}>{ev.previousValueAr} ← </span>
                        )}
                        <span className="font-semibold">{ev.nextValueAr}</span>
                      </div>
                    )}
                    <div className={`mt-0.5 text-[10px] ${mutedText}`}>
                      المنفذ: {ev.actorName}
                      {ev.reasonAr ? ` · ${ev.reasonAr}` : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Action Bar */}
        {permissions.canManageUsers && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-inherit px-5 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onEdit(user)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B563F]"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>تعديل وتغيير الدور</span>
              </button>
              <button
                type="button"
                disabled={busy || user.status === "disabled"}
                onClick={() => onResetPassword(user)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-950 hover:bg-amber-100 disabled:opacity-45 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>إعادة تعيين كلمة المرور</span>
              </button>
            </div>

            <div>
              {user.status === "disabled" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onReactivate(user)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>إعادة تفعيل الحساب</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDisable(user)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>تعطيل الحساب</span>
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
