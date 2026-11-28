"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Check,
  Clock,
  Copy,
  ExternalLink,
  History,
  MessageSquarePlus,
  PauseCircle,
  QrCode,
  RotateCcw,
  ShieldAlert,
  User,
  X,
} from "lucide-react";
import {
  FOLLOW_UP_STATUS_META,
  SEVERITY_META,
} from "@/domain/delays/config";
import {
  buildOrderDetailDeepLink,
  describeDoorLocationAr,
  formatDurationAr,
  formatMonoDuration,
  formatRiyadhDateTimeCompact,
} from "@/domain/delays/engine";
import type {
  DelayDoorRecordDto,
  DelayFollowUpAlertDto,
  DelayFollowUpNoteDto,
  DelayOverrunIncidentDto,
  DelayScanEventDto,
  DelayStaleIncidentDto,
  DelaysRoleKey,
  EvaluatedOverrunCase,
  EvaluatedStaleCase,
  FollowUpStatusKey,
} from "@/domain/delays/types";
import {
  COLOR_SWATCH_META,
  MODEL_LABEL_AR,
} from "@/domain/production-board/config";

interface DelayDoorDetailDrawerProps {
  door: DelayDoorRecordDto | null;
  overrunCase: EvaluatedOverrunCase | null;
  staleCase: EvaluatedStaleCase | null;
  scanEvents: DelayScanEventDto[];
  alerts: DelayFollowUpAlertDto[];
  notes: DelayFollowUpNoteDto[];
  incidents: DelayOverrunIncidentDto[];
  staleIncidents: DelayStaleIncidentDto[];
  role: DelaysRoleKey;
  canMutate: boolean;
  darkMode: boolean;
  onClose: () => void;
  onOpenAlertModal: (doorCode: string) => void;
  onOpenNoteModal: (doorCode: string) => void;
  onUpdateFollowUpStatus: (
    doorCode: string,
    incidentKind: "OVERRUN" | "STALE" | "BOTH",
    incidentCode: string | null,
    status: FollowUpStatusKey
  ) => void;
  onCopyDoorCode: (doorCode: string) => void;
}

export function DelayDoorDetailDrawer({
  door,
  overrunCase,
  staleCase,
  scanEvents,
  alerts,
  notes,
  incidents,
  staleIncidents,
  role,
  canMutate,
  darkMode,
  onClose,
  onOpenAlertModal,
  onOpenNoteModal,
  onUpdateFollowUpStatus,
  onCopyDoorCode,
}: DelayDoorDetailDrawerProps) {
  const [innerTab, setInnerTab] = useState<"timeline" | "notes" | "alerts">(
    "timeline"
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!door) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [door, onClose]);

  const timeline = useMemo(() => {
    if (!door) return [];
    const items: Array<{
      id: string;
      at: string;
      kind: "scan" | "op" | "alert" | "note";
      titleAr: string;
      metaAr: string;
      detailAr?: string | null;
    }> = [];

    for (const ev of door.events) {
      items.push({
        id: `op-${ev.eventId}`,
        at: ev.timestamp,
        kind: "op",
        titleAr: `${ev.typeLabelAr} — ${ev.stationLabelAr}`,
        metaAr: ev.actorName,
        detailAr: ev.notesAr,
      });
    }
    for (const sc of scanEvents) {
      items.push({
        id: `sc-${sc.scanCode}`,
        at: sc.scannedAt,
        kind: "scan",
        titleAr: `مسح فعلي (${sc.locationLabelAr})`,
        metaAr: `${sc.operatorName} · ${sc.sourceScreen}`,
        detailAr: sc.notesAr,
      });
    }
    for (const al of alerts) {
      items.push({
        id: `al-${al.alertCode}`,
        at: al.createdAt,
        kind: "alert",
        titleAr: `تنبيه متابعة تجريبي → ${al.targetRecipientLabelAr}`,
        metaAr: al.createdByName,
        detailAr: al.messageAr,
      });
    }
    for (const nt of notes) {
      items.push({
        id: `nt-${nt.noteCode}`,
        at: nt.createdAt,
        kind: "note",
        titleAr: `ملاحظة متابعة (${nt.categoryLabelAr})`,
        metaAr: nt.authorName,
        detailAr: nt.textAr,
      });
    }

    return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }, [door, scanEvents, alerts, notes]);

  if (!door) return null;

  const swatch = COLOR_SWATCH_META[door.colorCode];
  const locationLabel = describeDoorLocationAr(door);
  const currentFollowUpStatus: FollowUpStatusKey =
    overrunCase?.followUpStatus ?? staleCase?.followUpStatus ?? "NEW";
  const orderHref = buildOrderDetailDeepLink({
    orderCode: door.orderCode,
    doorCode: door.doorCode,
    role,
  });

  const panelBg = darkMode
    ? "bg-[#171412] text-[#F5EFE8] border-[#2E2823]"
    : "bg-white text-[#171412] border-[#E6DDD1]";
  const subSurface = darkMode
    ? "bg-[#221D1A] border-[#332C26]"
    : "bg-[#FAF8F5] border-[#EAE2D7]";
  const mutedText = darkMode ? "text-[#A79B8E]" : "text-[#5C534B]";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="door-detail-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        data-testid="door-detail-drawer"
        className={`relative flex h-full w-full max-w-[540px] flex-col border-r shadow-2xl ${panelBg}`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E6DDD1]/80 dark:border-[#2E2823] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="door-detail-drawer-title"
                dir="ltr"
                className="font-mono text-lg font-extrabold text-[#0E6B4E] dark:text-[#34D399]"
              >
                {door.doorCode}
              </h2>
              <button
                type="button"
                onClick={() => {
                  onCopyDoorCode(door.doorCode);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E6DDD1] dark:border-[#332C26] px-2 py-0.5 text-[11px] font-semibold hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420]"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-[#0E6B4E]" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>نسخ</span>
                  </>
                )}
              </button>
              <span
                dir="ltr"
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${subSurface}`}
              >
                {door.orderCode}
              </span>
            </div>
            <p className={`mt-1 text-xs ${mutedText} truncate`}>
              {door.customerName} · {MODEL_LABEL_AR[door.modelCode]} ·{" "}
              <span dir="ltr" className="font-mono">
                {door.widthMm}×{door.heightMm}×{door.wallThicknessMm}mm
              </span>
            </p>
          </div>

          <button
            type="button"
            aria-label="إغلاق درج التفاصيل"
            onClick={onClose}
            className="rounded-xl border border-[#E6DDD1] dark:border-[#332C26] p-2 hover:bg-[#F2EDE6] dark:hover:bg-[#2A2420] transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Status Badges Row */}
          <div className="flex flex-wrap items-center gap-1.5">
            {overrunCase && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${
                  darkMode
                    ? SEVERITY_META[overrunCase.severity.level].darkBadgeClass
                    : SEVERITY_META[overrunCase.severity.level].badgeClass
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>متأخر تشغيلياً ({overrunCase.severity.labelAr})</span>
              </span>
            )}
            {staleCase && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${
                  darkMode
                    ? SEVERITY_META[staleCase.severity.level].darkBadgeClass
                    : SEVERITY_META[staleCase.severity.level].badgeClass
                }`}
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>راكد — دون مسح ({staleCase.severity.labelAr})</span>
              </span>
            )}
            {(overrunCase?.isDeliveryLate || staleCase?.isDeliveryLate) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-purple-300 bg-purple-50 text-purple-900 px-2.5 py-1 text-xs font-bold">
                <AlertOctagon className="h-3.5 w-3.5" />
                <span>متأخر عن موعد التسليم</span>
              </span>
            )}
            {door.isStopped && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 text-rose-900 px-2.5 py-1 text-xs font-bold">
                <PauseCircle className="h-3.5 w-3.5" />
                <span>متوقف حالياً</span>
              </span>
            )}
            {door.isRework && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 text-amber-950 px-2.5 py-1 text-xs font-bold">
                <RotateCcw className="h-3.5 w-3.5" />
                <span>إعادة عمل</span>
              </span>
            )}
          </div>

          {/* Engineering Revision / Active Stop Callout (Section 35!) */}
          {door.isStopped && door.activeStop && (
            <div className="rounded-xl border border-rose-300 bg-rose-50/90 dark:bg-rose-950/40 dark:border-rose-500/40 p-3 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-rose-900 dark:text-rose-200">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>سبب التوقف المسجل:</span>
              </div>
              <p className="mt-1 text-rose-800 dark:text-rose-100 leading-relaxed">
                {door.activeStop.reasonAr}
              </p>
              {door.activeStop.reasonCode === "SPEC_REVISION" && (
                <p className="mt-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  تنبيه حوكمة (الشاشة 08): إضافة ملاحظة من مدير الإنتاج لا تُعد موافقة على استئناف عملية موقوفة بسبب مراجعة هندسية.
                </p>
              )}
            </div>
          )}

          {/* Specs & Location Grid */}
          <div className={`rounded-xl border p-3.5 grid grid-cols-2 gap-3 text-xs ${subSurface}`}>
            <div>
              <span className={mutedText}>الموقع التشغيلي الحالي</span>
              <div className="mt-0.5 font-bold">{locationLabel}</div>
            </div>
            <div>
              <span className={mutedText}>العامل / الفريق المرتبط</span>
              <div className="mt-0.5 font-bold flex items-center gap-1">
                <User className="h-3.5 w-3.5 text-[#B87A3D]" />
                <span>
                  {overrunCase?.operatorName ?? staleCase?.operatorName ?? "—"}
                </span>
              </div>
            </div>
            <div>
              <span className={mutedText}>اللون والتشطيب</span>
              <div className="mt-0.5 font-semibold flex items-center gap-1.5">
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border"
                  style={{
                    backgroundColor: swatch?.baseHex ?? "#D4B084",
                    borderColor: swatch?.borderHex ?? "#A47E4F",
                  }}
                />
                <span>{door.colorNameAr}</span>
              </div>
            </div>
            <div>
              <span className={mutedText}>نسخة المواصفات</span>
              <div dir="ltr" className="mt-0.5 font-mono font-bold text-right">
                {door.specVersion}
              </div>
            </div>
          </div>

          {/* Live Timing Metrics Card */}
          <div className={`rounded-xl border p-3.5 space-y-3 text-xs ${subSurface}`}>
            <h3 className="font-bold text-xs uppercase tracking-wide text-[#99612B]">
              القياسات الزمنية الدقيقة (مشتقة من مصدر بيانات واحد)
            </h3>

            {overrunCase && (
              <div className="grid grid-cols-3 gap-2 rounded-lg bg-white/80 dark:bg-[#171412] p-2.5 border border-[#E6DDD1]/70 dark:border-[#332C26]">
                <div>
                  <div className={`text-[10px] ${mutedText}`}>التشغيل الفعلي</div>
                  <div dir="ltr" className="font-mono text-sm font-extrabold">
                    {formatMonoDuration(overrunCase.activeProcessingMs)}
                  </div>
                  {overrunCase.isStopped && (
                    <div className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      مجمد أثناء التوقف
                    </div>
                  )}
                </div>
                <div>
                  <div className={`text-[10px] ${mutedText}`}>المدة المرجعية</div>
                  <div dir="ltr" className="font-mono text-sm font-bold">
                    {Math.round(overrunCase.expectedDurationMs / 60_000)}m
                  </div>
                </div>
                <div>
                  <div className={`text-[10px] ${mutedText}`}>مقدار التجاوز</div>
                  <div
                    dir="ltr"
                    className="font-mono text-sm font-extrabold text-rose-700 dark:text-rose-300"
                  >
                    +{formatMonoDuration(overrunCase.overrunMs)} ({overrunCase.overrunPct}%)
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg bg-white/80 dark:bg-[#171412] p-2.5 border border-[#E6DDD1]/70 dark:border-[#332C26]">
                <div className={`text-[10px] ${mutedText}`}>آخر مسح فعلي (lastScanAt)</div>
                {staleCase?.scanBasis === "ENTERED_LOCATION_FALLBACK" ? (
                  <>
                    <div className="font-bold text-amber-800 dark:text-amber-300 mt-0.5">
                      لم يُسجل مسح
                    </div>
                    <div className={`text-[10px] mt-0.5 ${mutedText}`}>
                      محسوب منذ دخول الموقع (
                      {formatRiyadhDateTimeCompact(door.enteredLocationAt)})
                    </div>
                  </>
                ) : (
                  <div dir="ltr" className="font-mono text-xs font-bold mt-0.5 text-right">
                    {formatRiyadhDateTimeCompact(
                      staleCase?.lastScanAt ??
                        overrunCase?.lastScanAt ??
                        door.lastScanAt
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-lg bg-white/80 dark:bg-[#171412] p-2.5 border border-[#E6DDD1]/70 dark:border-[#332C26]">
                <div className={`text-[10px] ${mutedText}`}>
                  آخر تقدم تشغيلي (lastProgressAt)
                </div>
                <div dir="ltr" className="font-mono text-xs font-bold mt-0.5 text-right">
                  {formatRiyadhDateTimeCompact(door.lastProgressAt)}
                </div>
              </div>
            </div>

            {staleCase && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/70 dark:bg-amber-950/30 dark:border-amber-500/40 px-3 py-2 text-xs">
                <span>
                  مدة عدم المسح:{" "}
                  <strong>{formatDurationAr(staleCase.inactivityMs)}</strong>
                </span>
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  تجاوز العتبة: +{formatDurationAr(staleCase.exceededByMs)}
                </span>
              </div>
            )}

            {door.isStopped && (overrunCase?.stopDurationMs || staleCase?.stopDurationMs) ? (
              <div className="flex items-center justify-between text-xs pt-1">
                <span className={mutedText}>مدة التوقف الحالية (منفصلة عن التشغيل الفعلي):</span>
                <span dir="ltr" className="font-mono font-bold text-rose-700 dark:text-rose-300">
                  {formatMonoDuration(
                    overrunCase?.stopDurationMs || staleCase?.stopDurationMs || 0
                  )}
                </span>
              </div>
            ) : null}
          </div>

          {/* Administrative Follow-up Status (Section 28) */}
          {(overrunCase || staleCase) && (
            <div className={`rounded-xl border p-3.5 ${subSurface}`}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold">حالة المتابعة الإدارية</span>
                <span className={`text-[10px] ${mutedText}`}>
                  لا تغير الحالة التشغيلية أو موقع الباب
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(
                  [
                    "NEW",
                    "FOLLOWED_UP",
                    "AWAITING_STATION",
                    "NEEDS_ESCALATION",
                  ] as const
                ).map((st) => {
                  const meta = FOLLOW_UP_STATUS_META[st];
                  const active = currentFollowUpStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={!canMutate}
                      onClick={() =>
                        onUpdateFollowUpStatus(
                          door.doorCode,
                          overrunCase && staleCase
                            ? "BOTH"
                            : overrunCase
                              ? "OVERRUN"
                              : "STALE",
                          overrunCase && staleCase
                            ? null
                            : (overrunCase?.openIncident?.incidentCode ??
                              staleCase?.openIncident?.incidentCode ??
                              null),
                          st
                        )
                      }
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                        active
                          ? "bg-[#171412] text-white border-[#171412]"
                          : "bg-white dark:bg-[#1A1614] border-[#E6DDD1] dark:border-[#332C26] hover:border-[#B87A3D]"
                      }`}
                    >
                      {meta.labelAr}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Actions Bar */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!canMutate}
              onClick={() => onOpenAlertModal(door.doorCode)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#0B563F] disabled:opacity-45 transition"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>تنبيه المحطة</span>
            </button>
            <button
              type="button"
              disabled={!canMutate}
              onClick={() => onOpenNoteModal(door.doorCode)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#B87A3D] bg-[#B87A3D]/10 px-3 py-2.5 text-xs font-bold text-[#7B4C1F] dark:text-[#E6C093] hover:bg-[#B87A3D]/20 disabled:opacity-45 transition"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              <span>إضافة ملاحظة</span>
            </button>
            <Link
              href={orderHref}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#171412] dark:border-[#E6DDD1] px-3 py-2.5 text-xs font-bold hover:bg-[#171412] hover:text-white dark:hover:bg-[#E6DDD1] dark:hover:text-[#171412] transition"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>فتح الطلب</span>
            </Link>
          </div>

          {/* Historical Incidents for this door (Overrun + Stale Open/Closed — Section 28) */}
          {(incidents.length > 0 || staleIncidents.length > 0) && (
            <div className={`rounded-xl border p-3 text-xs space-y-3 ${subSurface}`}>
              {incidents.length > 0 && (
                <div>
                  <div className="font-bold mb-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>سجل حوادث تجاوز زمن التشغيل ({incidents.length})</span>
                  </div>
                  <div className="space-y-1.5">
                    {incidents.slice(0, 4).map((inc) => (
                      <div
                        key={inc.incidentCode}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span dir="ltr" className="font-mono font-semibold">
                          {inc.incidentCode}
                        </span>
                        <span className={mutedText}>
                          {formatRiyadhDateTimeCompact(inc.startedAt)}
                        </span>
                        <span
                          className={`font-bold ${
                            inc.status === "CLOSED"
                              ? "text-stone-600 dark:text-stone-300"
                              : "text-rose-700 dark:text-rose-300"
                          }`}
                        >
                          {inc.status === "CLOSED" ? "مغلقة" : "مفتوحة"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {staleIncidents.length > 0 && (
                <div
                  className={
                    incidents.length > 0
                      ? "pt-2.5 border-t border-[#E6DDD1]/80 dark:border-[#332C26]"
                      : ""
                  }
                >
                  <div className="font-bold mb-1.5 flex items-center gap-1.5">
                    <QrCode className="h-3.5 w-3.5 text-[#0E6B4E]" />
                    <span>سجل حالات الركود — مفتوحة ومغلقة ({staleIncidents.length})</span>
                  </div>
                  <div className="space-y-2">
                    {staleIncidents.slice(0, 4).map((st) => (
                      <div
                        key={st.incidentCode}
                        className="rounded-lg bg-white/75 dark:bg-[#171412] border border-[#E6DDD1]/70 dark:border-[#332C26] p-2 text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="font-mono font-semibold">
                            {st.incidentCode}
                          </span>
                          <span className={mutedText}>
                            العتبة عند التسجيل: {st.thresholdHoursAtCreation} س
                          </span>
                          <span
                            className={`font-bold ${
                              st.status === "CLOSED"
                                ? "text-emerald-700 dark:text-emerald-300"
                                : "text-amber-800 dark:text-amber-300"
                            }`}
                          >
                            {st.status === "CLOSED" ? "مغلقة" : "مفتوحة"}
                          </span>
                        </div>
                        {st.closedReasonAr && (
                          <p className={`mt-1 text-[10px] ${mutedText}`}>
                            {st.closedReasonAr}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tabs: Timeline / Notes / Alerts */}
          <div>
            <div className="flex items-center gap-1 border-b border-[#E6DDD1] dark:border-[#2E2823] mb-3">
              {[
                { key: "timeline" as const, label: `السجل الزمني (${timeline.length})` },
                { key: "notes" as const, label: `الملاحظات (${notes.length})` },
                { key: "alerts" as const, label: `التنبيهات (${alerts.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setInnerTab(t.key)}
                  className={`px-3 py-2 text-xs font-bold border-b-2 transition ${
                    innerTab === t.key
                      ? "border-[#0E6B4E] text-[#0E6B4E] dark:text-[#34D399]"
                      : `border-transparent ${mutedText}`
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {innerTab === "timeline" && (
              <div className="space-y-2">
                {timeline.length === 0 ? (
                  <p className={`text-xs py-4 text-center ${mutedText}`}>
                    لا توجد أحداث مسجلة لهذا الباب.
                  </p>
                ) : (
                  timeline.slice(0, 18).map((item) => (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-2.5 text-xs ${subSurface}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{item.titleAr}</span>
                        <span dir="ltr" className={`font-mono text-[10px] ${mutedText}`}>
                          {formatRiyadhDateTimeCompact(item.at)}
                        </span>
                      </div>
                      <div className={`text-[11px] mt-0.5 ${mutedText}`}>
                        بواسطة: {item.metaAr}
                      </div>
                      {item.detailAr && (
                        <p className="mt-1 text-[11px] leading-relaxed">
                          {item.detailAr}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {innerTab === "notes" && (
              <div className="space-y-2">
                {notes.length === 0 ? (
                  <p className={`text-xs py-4 text-center ${mutedText}`}>
                    لا توجد ملاحظات متابعة مسجلة بعد لهذا الباب.
                  </p>
                ) : (
                  notes.map((n) => (
                    <div
                      key={n.noteCode}
                      className={`rounded-xl border p-3 text-xs ${subSurface}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#99612B]">
                          {n.categoryLabelAr}
                        </span>
                        <span dir="ltr" className={`font-mono text-[10px] ${mutedText}`}>
                          {formatRiyadhDateTimeCompact(n.createdAt)}
                        </span>
                      </div>
                      <p className="mt-1 leading-relaxed">{n.textAr}</p>
                      <div className={`mt-1.5 text-[10px] ${mutedText}`}>
                        المستخدم: {n.authorName} · رمز الملاحظة:{" "}
                        <span dir="ltr" className="font-mono">
                          {n.noteCode}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {innerTab === "alerts" && (
              <div className="space-y-2">
                {alerts.length === 0 ? (
                  <p className={`text-xs py-4 text-center ${mutedText}`}>
                    لم يُسجل أي تنبيه محطة لهذا الباب بعد.
                  </p>
                ) : (
                  alerts.map((a) => (
                    <div
                      key={a.alertCode}
                      className={`rounded-xl border p-3 text-xs ${subSurface}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-[#0E6B4E] dark:text-[#34D399]">
                          <History className="h-3.5 w-3.5" />
                          <span>تمت محاكاة الإرسال</span>
                        </span>
                        <span dir="ltr" className={`font-mono text-[10px] ${mutedText}`}>
                          {formatRiyadhDateTimeCompact(a.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 font-semibold">
                        المستلم: {a.targetRecipientLabelAr}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed">{a.messageAr}</p>
                      <div className={`mt-1.5 text-[10px] ${mutedText}`}>
                        بواسطة: {a.createdByName} ·{" "}
                        <span dir="ltr" className="font-mono">
                          {a.alertCode}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
