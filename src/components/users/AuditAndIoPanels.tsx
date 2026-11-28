"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Factory,
  FileJson,
  History,
  Info,
  Laptop,
  Lock,
  LogOut,
  Search,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type { CatalogStation5Code } from "@/domain/catalog-studio/types";
import {
  IAM_AUDIT_ACTION_LABELS,
  IAM_ROLES,
  IAM_ROLE_ORDER,
} from "@/domain/users/config";
import { evaluateStationWorkerAccess } from "@/domain/users/engine";
import type {
  IamAuditActionType,
  IamAuditEventDto,
  IamExportBundle,
  IamFactoryStationRef,
  IamRoleKey,
  IamSessionStatus,
  IamStationAccessCheckResult,
  IamUserDto,
  IamUserSessionDto,
  IamWorkspacePermissions,
} from "@/domain/users/types";
import { formatRiyadhDateTime } from "@/domain/work-orders/constants";

interface AuditAndSessionsPanelProps {
  users: IamUserDto[];
  sessions: IamUserSessionDto[];
  auditEvents: IamAuditEventDto[];
  stations: IamFactoryStationRef[];
  permissions: IamWorkspacePermissions;
  nowMs: number;
  darkMode: boolean;
  busy: boolean;
  onSelectUser: (userId: string) => void;
  onRevokeSingleSession: (sessionId: string) => void;
  onRevokeAllSessions: (user: IamUserDto) => void;
}

export function AuditAndSessionsPanel({
  users,
  sessions,
  auditEvents,
  stations,
  permissions,
  nowMs,
  darkMode,
  busy,
  onSelectUser,
  onRevokeSingleSession,
  onRevokeAllSessions,
}: AuditAndSessionsPanelProps) {
  // Sessions filters
  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    IamSessionStatus | "ALL"
  >("ALL");
  const [sessionQuery, setSessionQuery] = useState("");

  // Station 11 Eligibility Tester (Section 20)
  const defaultWorker = useMemo(
    () =>
      users.find((u) => u.userId === "USR-SW-002") ??
      users.find((u) => u.roleId === "station_worker") ??
      users[0] ??
      null,
    [users]
  );
  const [simWorkerId, setSimWorkerId] = useState<string>(
    defaultWorker?.userId ?? ""
  );
  const [simStationCode, setSimStationCode] =
    useState<CatalogStation5Code>("AUTO_LINE");
  const [serverStationCheck, setServerStationCheck] =
    useState<IamStationAccessCheckResult | null>(null);
  const [checkingStation, setCheckingStation] = useState(false);

  // Audit filters
  const [auditUserQuery, setAuditUserQuery] = useState("");
  const [auditActorQuery, setAuditActorQuery] = useState("");
  const [auditActionFilter, setAuditActionFilter] = useState<
    IamAuditActionType | "ALL"
  >("ALL");
  const [auditRoleFilter, setAuditRoleFilter] = useState<IamRoleKey | "ALL">(
    "ALL"
  );
  const [auditWindowFilter, setAuditWindowFilter] = useState<
    "ALL" | "24H" | "7D" | "30D"
  >("ALL");
  const [selectedEvent, setSelectedEvent] = useState<IamAuditEventDto | null>(
    null
  );

  const selectedSimWorker = useMemo(
    () => users.find((u) => u.userId === simWorkerId) ?? defaultWorker,
    [users, simWorkerId, defaultWorker]
  );

  const liveLocalStationVerdict = useMemo(() => {
    if (!selectedSimWorker) return null;
    return evaluateStationWorkerAccess(
      selectedSimWorker,
      simStationCode,
      stations
    );
  }, [selectedSimWorker, simStationCode, stations]);

  const activeVerdict =
    serverStationCheck &&
    selectedSimWorker &&
    serverStationCheck.workerUserId === selectedSimWorker.userId &&
    serverStationCheck.targetStationCode === simStationCode
      ? serverStationCheck
      : liveLocalStationVerdict;

  const runLiveServerStationCheck = async () => {
    if (!selectedSimWorker) return;
    setCheckingStation(true);
    try {
      const res = await fetch(
        `/api/users/station-check?userId=${encodeURIComponent(selectedSimWorker.userId)}&stationCode=${encodeURIComponent(simStationCode)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as IamStationAccessCheckResult;
        setServerStationCheck(data);
      }
    } finally {
      setCheckingStation(false);
    }
  };

  const filteredSessions = useMemo(() => {
    const q = sessionQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (sessionStatusFilter !== "ALL" && s.status !== sessionStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.userName.toLowerCase().includes(q) ||
        s.userId.toLowerCase().includes(q) ||
        s.sessionId.toLowerCase().includes(q) ||
        s.deviceLabelAr.toLowerCase().includes(q)
      );
    });
  }, [sessions, sessionStatusFilter, sessionQuery]);

  const filteredAudit = useMemo(() => {
    const uq = auditUserQuery.trim().toLowerCase();
    const aq = auditActorQuery.trim().toLowerCase();
    const cutoffMs =
      auditWindowFilter === "24H"
        ? nowMs - 24 * 3_600_000
        : auditWindowFilter === "7D"
          ? nowMs - 7 * 86_400_000
          : auditWindowFilter === "30D"
            ? nowMs - 30 * 86_400_000
            : 0;

    return auditEvents.filter((ev) => {
      if (auditActionFilter !== "ALL" && ev.action !== auditActionFilter) {
        return false;
      }
      if (auditRoleFilter !== "ALL" && ev.targetUserRole !== auditRoleFilter) {
        return false;
      }
      if (cutoffMs > 0) {
        const ts = Date.parse(ev.occurredAt);
        if (Number.isFinite(ts) && ts < cutoffMs) return false;
      }
      if (
        uq &&
        !ev.targetUserName.toLowerCase().includes(uq) &&
        !ev.targetUserId.toLowerCase().includes(uq)
      ) {
        return false;
      }
      if (
        aq &&
        !ev.actorName.toLowerCase().includes(aq) &&
        !ev.actorId.toLowerCase().includes(aq)
      ) {
        return false;
      }
      return true;
    });
  }, [
    auditEvents,
    auditUserQuery,
    auditActorQuery,
    auditActionFilter,
    auditRoleFilter,
    auditWindowFilter,
    nowMs,
  ]);

  const cardBg = darkMode
    ? "bg-[#1E1A17] border-[#332C26] text-[#F5EFE6]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const subtleBg = darkMode
    ? "bg-[#26211D] border-[#3A322B]"
    : "bg-[#FAF8F5] border-[#E6DDD1]";
  const inputBg = darkMode
    ? "border-[#3A322B] bg-[#14110F] text-[#F5EFE6]"
    : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  const activeSessionsCount = sessions.filter((s) => s.status === "active").length;
  const revokedSessionsCount = sessions.filter((s) => s.status === "revoked").length;
  const expiredSessionsCount = sessions.filter((s) => s.status === "expired").length;

  return (
    <div className="space-y-5">
      {/* Honesty Notice & Station 11 Eligibility Simulator */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Session Governance Notice */}
        <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
              <Laptop className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold">
                مركز الجلسات التجريبية وإبطال الوصول
              </h2>
              <p className={`mt-1 text-xs leading-relaxed ${mutedText}`}>
                إبطال الجلسات هنا يحدّث سجل الجلسات المحفوظة بقاعدة البيانات ويمنع استمرار محاكاة الجلسة ويوثّق الحدث في سجل التدقيق.{" "}
                <strong>لا ندّعي إنهاء جلسات فعلية على أجهزة خارجية غير متصلة بالخادم.</strong>
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className={`rounded-xl border p-2.5 ${subtleBg}`}>
              <div className="font-mono text-lg font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">
                {activeSessionsCount}
              </div>
              <div className={mutedText}>جلسات نشطة</div>
            </div>
            <div className={`rounded-xl border p-2.5 ${subtleBg}`}>
              <div className="font-mono text-lg font-bold text-rose-700 dark:text-rose-400" dir="ltr">
                {revokedSessionsCount}
              </div>
              <div className={mutedText}>جلسات مبطلة</div>
            </div>
            <div className={`rounded-xl border p-2.5 ${subtleBg}`}>
              <div className="font-mono text-lg font-bold" dir="ltr">
                {expiredSessionsCount}
              </div>
              <div className={mutedText}>منتهية</div>
            </div>
          </div>
        </div>

        {/* Station 11 Worker Eligibility Simulator (Section 20) */}
        <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Factory className="h-5 w-5 text-[#B87A3D]" />
              <h3 className="font-display text-sm font-bold">
                فاحص أهلية العامل لشاشة المحطة (11-station)
              </h3>
            </div>
            <Link
              href="/station"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0E6B4E] hover:underline dark:text-emerald-400"
            >
              <span>فتح شاشة المحطة 11</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <select
              aria-label="اختر مستخدماً لفحص أهلية المحطة"
              value={selectedSimWorker?.userId ?? ""}
              onChange={(e) => {
                setSimWorkerId(e.target.value);
                setServerStationCheck(null);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
            >
              {users.map((u) => (
                <option key={u.userId} value={u.userId}>
                  {u.fullName} — {u.roleNameAr}
                  {u.assignedStationNameAr ? ` (${u.assignedStationNameAr})` : ""}
                </option>
              ))}
            </select>

            <select
              aria-label="اختر محطة التشغيل المستهدفة"
              value={simStationCode}
              onChange={(e) => {
                setSimStationCode(e.target.value as CatalogStation5Code);
                setServerStationCheck(null);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${inputBg}`}
            >
              {stations.map((st) => (
                <option key={st.stationId} value={st.stationCode}>
                  {st.sequence}. {st.stationNameAr} ({st.stationCode})
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={checkingStation || !selectedSimWorker}
              onClick={runLiveServerStationCheck}
              className="rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-bold text-white hover:bg-[#0B563F] disabled:opacity-50"
            >
              {checkingStation ? "جاري التحقق..." : "تحقق حي من الخادم"}
            </button>
          </div>

          {activeVerdict && (
            <div
              data-testid="station-eligibility-verdict"
              className={`rounded-xl border p-3 text-xs leading-relaxed ${
                activeVerdict.allowed
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : "border-rose-300 bg-rose-50 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
              }`}
            >
              <div className="flex items-start gap-2 font-bold">
                {activeVerdict.allowed ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{activeVerdict.messageAr}</span>
              </div>
              <p className="mt-1 text-[11px] opacity-80">
                {activeVerdict.historicalOperationsPreservedNoteAr}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Global Sessions Registry */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="font-display text-sm font-bold">
            سجل الجلسات التجريبية ({filteredSessions.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className={`pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedText}`}
              />
              <input
                type="text"
                value={sessionQuery}
                onChange={(e) => setSessionQuery(e.target.value)}
                placeholder="بحث بالمستخدم أو الجهاز..."
                className={`rounded-xl border py-1.5 pr-8 pl-3 text-xs ${inputBg}`}
              />
            </div>
            <select
              aria-label="تصفية الجلسات حسب الحالة"
              value={sessionStatusFilter}
              onChange={(e) =>
                setSessionStatusFilter(
                  e.target.value as IamSessionStatus | "ALL"
                )
              }
              className={`rounded-xl border px-3 py-1.5 text-xs ${inputBg}`}
            >
              <option value="ALL">جميع حالات الجلسات</option>
              <option value="active">نشطة فقط</option>
              <option value="revoked">مبطلة فقط</option>
              <option value="expired">منتهية فقط</option>
            </select>
          </div>
        </div>

        {filteredSessions.length === 0 ? (
          <p className={`py-6 text-center text-xs ${mutedText}`}>
            لا توجد جلسات مطابقة لمعايير التصفية الحالية.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-right text-xs">
              <thead>
                <tr
                  className={`border-b ${
                    darkMode ? "border-[#332C26] text-[#B6ABA0]" : "border-[#E6DDD1] text-[#5C534B]"
                  }`}
                >
                  <th className="py-2 px-2">المستخدم</th>
                  <th className="py-2 px-2">الجهاز / المعرف</th>
                  <th className="py-2 px-2">بدء الجلسة</th>
                  <th className="py-2 px-2">آخر نشاط</th>
                  <th className="py-2 px-2">الحالة</th>
                  <th className="py-2 px-2 text-left">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {filteredSessions.map((s) => {
                  const owner = users.find((u) => u.userId === s.userId);
                  return (
                    <tr
                      key={s.sessionId}
                      className={`border-b last:border-b-0 ${
                        darkMode ? "border-[#2A241F]" : "border-[#F1EAE0]"
                      }`}
                    >
                      <td className="py-2.5 px-2">
                        <button
                          type="button"
                          onClick={() => onSelectUser(s.userId)}
                          className="font-bold hover:text-[#0E6B4E] hover:underline"
                        >
                          {s.userName}
                        </button>
                        <div className={`text-[10px] ${mutedText}`}>
                          {IAM_ROLES[s.userRole]?.nameAr ?? s.userRole} ·{" "}
                          <span className="font-mono" dir="ltr">
                            {s.userId}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-semibold">{s.deviceLabelAr}</div>
                        <div className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                          {s.sessionId}
                          {s.ipHint ? ` · ${s.ipHint}` : ""}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">{formatRiyadhDateTime(s.createdAt)}</td>
                      <td className="py-2.5 px-2">
                        {formatRiyadhDateTime(s.lastActivityAt)}
                      </td>
                      <td className="py-2.5 px-2">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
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
                        {s.revokedAt && (
                          <div className={`mt-0.5 text-[10px] ${mutedText}`}>
                            {formatRiyadhDateTime(s.revokedAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-left">
                        {permissions.canRevokeSessions && s.status === "active" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onRevokeSingleSession(s.sessionId)}
                              className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                            >
                              إبطال
                            </button>
                            {owner && owner.activeSessionsCount > 1 && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onRevokeAllSessions(owner)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
                                title="إنهاء جميع جلسات هذا المستخدم"
                              >
                                <LogOut className="h-3 w-3" />
                                <span>الكل</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className={`text-[11px] ${mutedText}`}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Immutable Administration Audit Trail (Sections 36 & 37) */}
      <div className={`rounded-2xl border p-4 space-y-4 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h3 className="font-display text-base font-bold">
                سجل الإدارة والتدقيق الأمني ({filteredAudit.length})
              </h3>
              <p className={`text-[11px] ${mutedText}`}>
                سجل إضافي فقط (Append-Only) محمي ضد التعديل والحذف، وخالٍ تماماً من كلمات المرور أو الرموز المؤقتة.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200">
            <Lock className="h-3.5 w-3.5" />
            غير قابل للتعديل أو الحذف
          </span>
        </div>

        {/* Audit Search & Filters */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="text"
            value={auditUserQuery}
            onChange={(e) => setAuditUserQuery(e.target.value)}
            placeholder="بحث بالمستخدم المتأثر..."
            className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
          />
          <input
            type="text"
            value={auditActorQuery}
            onChange={(e) => setAuditActorQuery(e.target.value)}
            placeholder="بحث بمنفذ الإجراء..."
            className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
          />
          <select
            aria-label="تصفية حسب نوع الإجراء"
            value={auditActionFilter}
            onChange={(e) =>
              setAuditActionFilter(
                e.target.value as IamAuditActionType | "ALL"
              )
            }
            className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
          >
            <option value="ALL">جميع أنواع الإجراءات</option>
            {Object.entries(IAM_AUDIT_ACTION_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="تصفية السجل حسب الدور"
            value={auditRoleFilter}
            onChange={(e) =>
              setAuditRoleFilter(e.target.value as IamRoleKey | "ALL")
            }
            className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
          >
            <option value="ALL">جميع الأدوار</option>
            {IAM_ROLE_ORDER.map((rId) => (
              <option key={rId} value={rId}>
                {IAM_ROLES[rId].nameAr}
              </option>
            ))}
          </select>
          <select
            aria-label="تصفية حسب الفترة الزمنية"
            value={auditWindowFilter}
            onChange={(e) =>
              setAuditWindowFilter(
                e.target.value as "ALL" | "24H" | "7D" | "30D"
              )
            }
            className={`rounded-xl border px-3 py-2 text-xs ${inputBg}`}
          >
            <option value="ALL">كامل الفترة</option>
            <option value="24H">آخر 24 ساعة</option>
            <option value="7D">آخر 7 أيام</option>
            <option value="30D">آخر 30 يوماً</option>
          </select>
        </div>

        {/* Audit Events List */}
        {filteredAudit.length === 0 ? (
          <p className={`py-8 text-center text-xs ${mutedText}`}>
            لا توجد أحداث تدقيق مطابقة للفلاتر المحددة.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredAudit.map((ev) => (
              <button
                key={ev.eventId}
                type="button"
                onClick={() => setSelectedEvent(ev)}
                className={`w-full rounded-xl border p-3 text-right transition hover:border-[#0E6B4E] ${subtleBg}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[#0E6B4E]/10 px-2 py-0.5 text-[11px] font-bold text-[#0E6B4E] dark:text-emerald-300">
                      {ev.actionLabelAr}
                    </span>
                    <span className="text-xs font-bold">
                      {ev.targetUserName}
                    </span>
                    <span className={`font-mono text-[10px] ${mutedText}`} dir="ltr">
                      ({ev.targetUserId})
                    </span>
                  </div>
                  <div className={`flex items-center gap-2 text-[11px] ${mutedText}`}>
                    <Clock className="h-3.5 w-3.5" />
                    <span>{formatRiyadhDateTime(ev.occurredAt)}</span>
                    <Eye className="h-3.5 w-3.5 opacity-70" />
                  </div>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {ev.previousValueAr && (
                    <span>
                      <span className={mutedText}>السابق: </span>
                      <span>{ev.previousValueAr}</span>
                    </span>
                  )}
                  {ev.nextValueAr && (
                    <span>
                      <span className={mutedText}>الجديد: </span>
                      <span className="font-semibold">{ev.nextValueAr}</span>
                    </span>
                  )}
                </div>
                <div className={`mt-1 text-[11px] ${mutedText}`}>
                  المنفذ: <strong>{ev.actorName}</strong> (
                  {IAM_ROLES[ev.actorRole]?.nameAr ?? ev.actorRole})
                  {ev.reasonAr ? ` · السبب: ${ev.reasonAr}` : ""}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Audit Event Detail Modal (Section 37) */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="تفاصيل حدث التدقيق"
        >
          <div className={`w-full max-w-lg rounded-2xl border p-5 shadow-2xl space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between gap-2 border-b border-inherit pb-3">
              <div className="flex items-center gap-2">
                <Info className="h-5 w-5 text-[#0E6B4E]" />
                <h3 className="font-display text-base font-bold">
                  تفاصيل حدث التدقيق الإداري
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                aria-label="إغلاق"
              >
                <X className="h-5 w-5 opacity-70" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className={mutedText}>معرف الحدث:</span>
                <span className="font-mono font-bold" dir="ltr">
                  {selectedEvent.eventId}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={mutedText}>الإجراء:</span>
                <span className="font-bold">{selectedEvent.actionLabelAr}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={mutedText}>المستخدم المتأثر:</span>
                <span className="font-bold">
                  {selectedEvent.targetUserName} ({selectedEvent.targetUserId})
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={mutedText}>المنفذ:</span>
                <span className="font-semibold">
                  {selectedEvent.actorName} (
                  {IAM_ROLES[selectedEvent.actorRole]?.nameAr ??
                    selectedEvent.actorRole}
                  )
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className={mutedText}>الوقت (الرياض):</span>
                <span>{formatRiyadhDateTime(selectedEvent.occurredAt)}</span>
              </div>
              <div className={`rounded-xl border p-3 space-y-1.5 ${subtleBg}`}>
                <div>
                  <strong>القيمة السابقة: </strong>
                  <span>{selectedEvent.previousValueAr ?? "—"}</span>
                </div>
                <div>
                  <strong>القيمة الجديدة: </strong>
                  <span>{selectedEvent.nextValueAr ?? "—"}</span>
                </div>
                <div>
                  <strong>السبب: </strong>
                  <span>{selectedEvent.reasonAr ?? "—"}</span>
                </div>
                {selectedEvent.sessionRef && (
                  <div>
                    <strong>المرجع: </strong>
                    <span className="font-mono" dir="ltr">
                      {selectedEvent.sessionRef}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// JSON IMPORT & EXPORT MODAL (Section 51 & Scenario 25)
// ============================================================================

export function UsersImportExportModal({
  open,
  darkMode,
  busy,
  onClose,
  onExport,
  onImport,
}: {
  open: boolean;
  darkMode: boolean;
  busy: boolean;
  onClose: () => void;
  onExport: (
    mode: "STANDARD" | "LIGHTWEIGHT_PRIVACY"
  ) => Promise<IamExportBundle | null>;
  onImport: (rawJsonText: string) => Promise<{
    ok: boolean;
    error?: string;
    details?: { errors?: string[]; conflicts?: string[] };
  }>;
}) {
  const [tab, setTab] = useState<"export" | "import">("export");
  const [exportMode, setExportMode] = useState<
    "STANDARD" | "LIGHTWEIGHT_PRIVACY"
  >("STANDARD");
  const [previewJson, setPreviewJson] = useState<string>("");
  const [importText, setImportText] = useState<string>("");
  const [importFeedback, setImportFeedback] = useState<{
    kind: "error" | "success";
    message: string;
    items?: string[];
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const modalBg = darkMode
    ? "bg-[#1E1A17] border-[#3A322B] text-[#F5EFE6]"
    : "bg-white border-[#E3D9CB] text-[#171412]";
  const inputBg = darkMode
    ? "border-[#3A322B] bg-[#14110F] text-[#F5EFE6]"
    : "border-[#DDD2C3] bg-[#FAF8F5] text-[#171412]";
  const mutedText = darkMode ? "text-[#B6ABA0]" : "text-[#5C534B]";

  const handleExportDownload = async () => {
    const bundle = await onExport(exportMode);
    if (!bundle) return;
    const text = JSON.stringify(bundle, null, 2);
    setPreviewJson(text);
    const blob = new Blob([text], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download =
      exportMode === "LIGHTWEIGHT_PRIVACY"
        ? "sindean-users-iam-privacy.json"
        : "sindean-users-iam-export.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportText(String(reader.result ?? ""));
      setImportFeedback(null);
    };
    reader.readAsText(file, "utf-8");
  };

  const handleImportSubmit = async () => {
    if (!importText.trim() || busy) return;
    setImportFeedback(null);
    const res = await onImport(importText);
    if (!res.ok) {
      const items = [
        ...(res.details?.errors ?? []),
        ...(res.details?.conflicts ?? []),
      ];
      setImportFeedback({
        kind: "error",
        message: res.error ?? "تعذر استيراد الملف.",
        items,
      });
    } else {
      setImportFeedback({
        kind: "success",
        message: "تم التحقق والاستيراد بنجاح دون تكرار المستخدمين أو سجل التدقيق.",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="استيراد وتصدير بيانات المستخدمين والصلاحيات JSON"
    >
      <div
        className={`flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${modalBg}`}
      >
        <div className="flex items-center justify-between border-b border-inherit px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h2 className="font-display text-base font-bold">
                تصدير واستيراد المستخدمين والصلاحيات (JSON)
              </h2>
              <p className={`text-xs ${mutedText}`}>
                خالٍ تماماً من كلمات المرور أو أسرار المصادقة — مع فحص صارم للتعارضات وعدم التكرار.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-5 w-5 opacity-70" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-inherit px-5 pt-3">
          <button
            type="button"
            onClick={() => setTab("export")}
            className={`border-b-2 pb-2.5 px-3 text-xs font-bold transition ${
              tab === "export"
                ? "border-[#0E6B4E] text-[#0E6B4E] dark:text-emerald-400"
                : "border-transparent opacity-65"
            }`}
          >
            تصدير JSON
          </button>
          <button
            type="button"
            onClick={() => setTab("import")}
            className={`border-b-2 pb-2.5 px-3 text-xs font-bold transition ${
              tab === "import"
                ? "border-[#0E6B4E] text-[#0E6B4E] dark:text-emerald-400"
                : "border-transparent opacity-65"
            }`}
          >
            استيراد JSON
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {tab === "export" ? (
            <>
              <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200 flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>ضمان الخصوصية والأمان (containsSecrets: false):</strong>{" "}
                  لا يتضمن ملف التصدير أي كلمات مرور أو كلمات مؤقتة أو رموز إعادة تعيين أو أسرار جلسات.
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setExportMode("STANDARD")}
                  className={`rounded-xl border p-3 text-right transition ${
                    exportMode === "STANDARD"
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/10"
                      : "border-inherit"
                  }`}
                >
                  <div className="font-bold">تصدير إداري قياسي</div>
                  <p className={`mt-1 text-[11px] ${mutedText}`}>
                    يتضمن المستخدمين والأدوار والصلاحيات والارتباطات والمحطات والجلسات التجريبية وسجل التدقيق (قابل لإعادة الاستيراد).
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setExportMode("LIGHTWEIGHT_PRIVACY")}
                  className={`rounded-xl border p-3 text-right transition ${
                    exportMode === "LIGHTWEIGHT_PRIVACY"
                      ? "border-[#0E6B4E] bg-[#0E6B4E]/10"
                      : "border-inherit"
                  }`}
                >
                  <div className="font-bold">تصدير مخفّف للخصوصية</div>
                  <p className={`mt-1 text-[11px] ${mutedText}`}>
                    يُقنّع أرقام الجوال ويستبعد الملاحظات الداخلية لتقليل مشاركة البيانات الشخصية.
                  </p>
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleExportDownload}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#0B563F] disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>تنزيل ملف المستخدمين والأدوار JSON</span>
              </button>

              {previewJson && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="font-bold">معاينة محتوى JSON المصدّر:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setImportText(previewJson);
                        setTab("import");
                      }}
                      className="text-[11px] font-bold text-[#0E6B4E] hover:underline"
                    >
                      نسخ إلى تبويب الاستيراد للاختبار ←
                    </button>
                  </div>
                  <pre
                    dir="ltr"
                    className={`max-h-52 overflow-auto rounded-xl border p-3 font-mono text-[11px] ${inputBg}`}
                  >
                    {previewJson}
                  </pre>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  يتحقق الاستيراد من إصدار المخطط، عدم وجود كلمات مرور مكشوفة، عدم تكرار المعرفات وأرقام الجوال، وصحة الأدوار والمحطات والارتباطات — دون استبدال صامت أو مضاعفة سجل التدقيق.
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-inherit px-3.5 py-2 text-xs font-bold hover:bg-stone-500/10"
                >
                  <Upload className="h-4 w-4" />
                  <span>اختيار ملف JSON عبر FileReader</span>
                </button>
              </div>

              <div>
                <label className="mb-1 block font-bold">
                  أو الصق محتوى ملف JSON مباشرة:
                </label>
                <textarea
                  rows={8}
                  dir="ltr"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder='{"schemaVersion": "1.0.0", "users": [...]}'
                  className={`w-full rounded-xl border p-3 font-mono text-[11px] ${inputBg}`}
                />
              </div>

              {importFeedback && (
                <div
                  role="alert"
                  className={`rounded-xl border p-3 space-y-1 ${
                    importFeedback.kind === "error"
                      ? "border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
                      : "border-emerald-400 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    {importFeedback.kind === "error" ? (
                      <AlertOctagon className="h-4 w-4 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    )}
                    <span>{importFeedback.message}</span>
                  </div>
                  {importFeedback.items && importFeedback.items.length > 0 && (
                    <ul className="mr-5 list-disc space-y-0.5 text-[11px]">
                      {importFeedback.items.slice(0, 6).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busy || !importText.trim()}
                  onClick={handleImportSubmit}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B563F] disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  <span>{busy ? "جاري التحقق والاستيراد..." : "التحقق واستيراد البيانات"}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
