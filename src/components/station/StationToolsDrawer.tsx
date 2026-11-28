"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  CameraOff,
  Clock,
  Download,
  ExternalLink,
  FlaskConical,
  History,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Upload,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { PRODUCTION_STATIONS_ORDER } from "@/domain/production-board/config";
import { formatRiyadhDateTime } from "@/domain/orders/constants";
import type { ProductionStationCode } from "@/domain/production-board/types";
import {
  STATION_DEMO_NAV_LINKS,
  STATION_PROFILES,
  STATION_TERMINAL_ROLES,
} from "@/domain/station/config";
import type {
  StationTerminalRoleKey,
  StationWorkspaceResponse,
} from "@/domain/station/types";

interface StationToolsDrawerProps {
  open: boolean;
  workspace: StationWorkspaceResponse;
  role: StationTerminalRoleKey;
  simulatedOffline: boolean;
  activeDoorCode: string | null;
  busy: boolean;
  onClose: () => void;
  onSimulateScan: (rawCode: string) => void;
  onTriggerOverrun: () => void;
  onToggleOffline: () => void;
  onPreviewCameraUnsupported: () => void;
  onSwitchStation: (stationCode: ProductionStationCode) => void;
  onSwitchRole: (role: StationTerminalRoleKey) => void;
  onExportJson: () => void;
  onImportJson: (rawJson: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
}

export function StationToolsDrawer({
  open,
  workspace,
  role,
  simulatedOffline,
  activeDoorCode,
  busy,
  onClose,
  onSimulateScan,
  onTriggerOverrun,
  onToggleOffline,
  onPreviewCameraUnsupported,
  onSwitchStation,
  onSwitchRole,
  onExportJson,
  onImportJson,
  onResetDemo,
}: StationToolsDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importText, setImportText] = useState("");
  const [showPasteImport, setShowPasteImport] = useState(false);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (content) {
        void onImportJson(content);
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="أدوات العرض التجريبي والمحاكاة"
      data-testid="station-tools-drawer"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-lg flex-col border-l-2 border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E3D9CB] bg-[#171412] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="h-5 w-5 text-[#D19A5E]" />
            <div>
              <h2 className="text-base font-black">أدوات العرض التجريبي والمحاكاة</h2>
              <p className="text-[11px] text-stone-300">
                أدوات اختبار للشركاء — منفصلة تماماً عن واجهة العامل الرئيسية
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-testid="close-tools-drawer-btn"
            aria-label="إغلاق أدوات العرض"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5 text-xs">
          {/* 1. Simulated Connectivity Outage Toggle (Section 24 — Honest Test Tool!) */}
          <section className="space-y-2.5 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-black">
                {simulatedOffline ? (
                  <WifiOff className="h-4 w-4 text-rose-600" />
                ) : (
                  <Wifi className="h-4 w-4 text-[#0E6B4E]" />
                )}
                <span>محاكاة حالة اتصال النظام (أداة اختبار)</span>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                  simulatedOffline
                    ? "bg-rose-100 text-rose-900"
                    : "bg-emerald-100 text-emerald-900"
                }`}
              >
                {simulatedOffline ? "انقطاع تجريبي مفعّل" : "متصل"}
              </span>
            </div>
            <p className="text-[11px] text-[#5C534B]">
              تُستخدم لاختبار السيناريو 12 (منع المسح والعمليات أثناء انقطاع
              الاتصال مع حفظ العملية الحالية واستعادتها فور العودة).
            </p>
            <button
              type="button"
              onClick={onToggleOffline}
              data-testid="demo-toggle-offline-btn"
              className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-black text-white ${
                simulatedOffline
                  ? "bg-[#0E6B4E] hover:bg-[#0a553d]"
                  : "bg-rose-700 hover:bg-rose-800"
              }`}
            >
              {simulatedOffline ? (
                <>
                  <Wifi className="h-4 w-4" />
                  <span>استعادة الاتصال التجريبي الآن</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-4 w-4" />
                  <span>محاكاة انقطاع الاتصال</span>
                </>
              )}
            </button>
          </section>

          {/* 2. Quick Stakeholder Scenarios (Scenarios 1–15) */}
          <section className="space-y-2.5 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-black">
              <ScanLine className="h-4 w-4 text-[#0E6B4E]" />
              <span>سيناريوهات المسح والتشغيل السريعة (1–15)</span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-valid-521"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000521");
                }}
                className="min-h-[46px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-right font-extrabold text-emerald-950 hover:bg-emerald-100 disabled:opacity-45"
              >
                <div>1. مسح باب صحيح (DR-000521)</div>
                <div className="text-[10px] font-semibold text-emerald-800">
                  مؤهل للقص · بلوط فاتح 900×2100
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-qr-522"
                onClick={() => {
                  onClose();
                  onSimulateScan("SINDEAN:DOOR:DR-000522");
                }}
                className="min-h-[46px] rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-right font-extrabold text-emerald-950 hover:bg-emerald-100 disabled:opacity-45"
              >
                <div>2. مسح QR كامل (DR-000522)</div>
                <div className="font-mono text-[10px] text-emerald-800" dir="ltr">
                  SINDEAN:DOOR:DR-000522
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-wrong-488"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000488");
                }}
                className="min-h-[46px] rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-right font-extrabold text-rose-950 hover:bg-rose-100 disabled:opacity-45"
              >
                <div>4. محطة خاطئة (DR-000488)</div>
                <div className="text-[10px] font-semibold text-rose-800">
                  مكانه: الخط الآلي ← رفض فوري
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-unknown-999999"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-999999");
                }}
                className="min-h-[46px] rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-right font-extrabold text-rose-950 hover:bg-rose-100 disabled:opacity-45"
              >
                <div>5. باب غير معروف (DR-999999)</div>
                <div className="text-[10px] font-semibold text-rose-800">
                  رفض دون إنشاء وحدة جديدة
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-order-qr"
                onClick={() => {
                  onClose();
                  onSimulateScan("SINDEAN:ORDER:ORD-2026-0042");
                }}
                className="min-h-[46px] rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-right font-extrabold text-rose-950 hover:bg-rose-100 disabled:opacity-45"
              >
                <div>6. رمز طلب بدل باب</div>
                <div className="font-mono text-[10px] text-rose-800" dir="ltr">
                  SINDEAN:ORDER:ORD-2026-0042
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-rework-529"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000529");
                }}
                className="min-h-[46px] rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-right font-extrabold text-amber-950 hover:bg-amber-100 disabled:opacity-45"
              >
                <div>9. إعادة عمل للقص (DR-000529)</div>
                <div className="text-[10px] font-semibold text-amber-800">
                  عدم مطابقة مقاس · حفظ السجل القديم
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-stopped-491"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000491");
                }}
                className="min-h-[46px] rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-right font-extrabold text-amber-950 hover:bg-amber-100 disabled:opacity-45"
              >
                <div>7/8. باب متوقف (DR-000491)</div>
                <div className="text-[10px] font-semibold text-amber-800">
                  نقص مادة (يتطلب اعتماد المشرف)
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-active-rescan"
                onClick={() => {
                  onClose();
                  onSimulateScan(activeDoorCode ?? "DR-000534");
                }}
                className="min-h-[46px] rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-right font-extrabold text-sky-950 hover:bg-sky-100 disabled:opacity-45"
              >
                <div>10. إعادة مسح الباب النشط</div>
                <div className="text-[10px] font-semibold text-sky-800">
                  استعادة {activeDoorCode ?? "DR-000534"} دون إعادة ضبط المؤقت
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-trigger-overrun-btn"
                onClick={() => {
                  onClose();
                  onTriggerOverrun();
                }}
                className="min-h-[46px] rounded-xl border border-rose-400 bg-rose-50 px-3 py-2 text-right font-extrabold text-rose-950 hover:bg-rose-100 disabled:opacity-45"
              >
                <div className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  <span>15. تجاوز الزمن المرجعي</span>
                </div>
                <div className="text-[10px] font-semibold text-rose-800">
                  مؤشر أحمر &gt; 100% دون إكمال تلقائي
                </div>
              </button>

              <button
                type="button"
                disabled={busy}
                data-testid="demo-camera-unsupported-btn"
                onClick={() => {
                  onClose();
                  onPreviewCameraUnsupported();
                }}
                className="min-h-[46px] rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-right font-extrabold text-stone-900 hover:bg-stone-100"
              >
                <div className="flex items-center gap-1">
                  <CameraOff className="h-3.5 w-3.5" />
                  <span>13. كاميرا غير مدعومة</span>
                </div>
                <div className="text-[10px] font-semibold text-stone-600">
                  معاينة رسالة البديل الآمن
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-ready-481"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000481");
                }}
                className="min-h-[46px] rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-right font-extrabold text-stone-900 hover:bg-stone-100 disabled:opacity-45"
              >
                <div>رفض باب جاهز (DR-000481)</div>
                <div className="text-[10px] font-semibold text-stone-600">
                  مرفوض بدون أمر إعادة عمل معتمد
                </div>
              </button>

              <button
                type="button"
                disabled={busy || simulatedOffline}
                data-testid="demo-scan-rework-other-492"
                onClick={() => {
                  onClose();
                  onSimulateScan("DR-000492");
                }}
                className="min-h-[46px] rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-right font-extrabold text-stone-900 hover:bg-stone-100 disabled:opacity-45"
              >
                <div>إعادة عمل لمحطة أخرى (DR-000492)</div>
                <div className="text-[10px] font-semibold text-stone-600">
                  موجهة للتلبيس ← رفض بالقص
                </div>
              </button>
            </div>
          </section>

          {/* 3. Station & Role Switcher (Demo & Governance Testing) */}
          <section className="space-y-3 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="text-sm font-black">تبديل المحطة والدور (للعرض فقط)</div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-bold text-[#5C534B]">المحطة الحالية</span>
                <select
                  value={workspace.station.stationCode}
                  onChange={(e) =>
                    onSwitchStation(e.target.value as ProductionStationCode)
                  }
                  data-testid="demo-station-select"
                  className="min-h-[44px] w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-bold"
                >
                  {PRODUCTION_STATIONS_ORDER.map((st) => (
                    <option key={st} value={st}>
                      {STATION_PROFILES[st].stationOrder}.{" "}
                      {STATION_PROFILES[st].stationFullTitleAr}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#5C534B]">الدور (RBAC)</span>
                <select
                  value={role}
                  onChange={(e) =>
                    onSwitchRole(e.target.value as StationTerminalRoleKey)
                  }
                  data-testid="demo-role-select"
                  className="min-h-[44px] w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 font-bold"
                >
                  {(
                    Object.keys(STATION_TERMINAL_ROLES) as StationTerminalRoleKey[]
                  ).map((r) => (
                    <option key={r} value={r}>
                      {STATION_TERMINAL_ROLES[r].titleAr}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-[11px] text-[#5C534B]">
              {STATION_TERMINAL_ROLES[role].scopeNoticeAr}
            </p>
          </section>

          {/* 4. JSON Export / Import & Demo Reset (Section 31) */}
          <section className="space-y-2.5 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="text-sm font-black">
              تصدير واستيراد بيانات المحطة (JSON)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={onExportJson}
                data-testid="station-export-json-btn"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#171412] px-3 font-extrabold text-white hover:bg-stone-800"
              >
                <Download className="h-4 w-4 text-[#D19A5E]" />
                <span>تصدير أحداث المحطة JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
                data-testid="station-import-file-btn"
                className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border-2 border-[#E3D9CB] bg-[#FAF8F5] px-3 font-extrabold hover:border-[#0E6B4E]"
              >
                <Upload className="h-4 w-4 text-[#0E6B4E]" />
                <span>استيراد بيانات المحطة JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowPasteImport((p) => !p)}
              className="text-[11px] font-bold text-[#0E6B4E] underline"
            >
              {showPasteImport
                ? "إخفاء لصق JSON المباشر"
                : "أو الصق محتوى JSON مباشرة للتحقق والاستيراد"}
            </button>

            {showPasteImport && (
              <div className="space-y-2 pt-1">
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  rows={4}
                  dir="ltr"
                  data-testid="station-import-textarea"
                  placeholder='{"schemaVersion":"1.0.0","stationCode":"CUTTING","doorUnits":[...]}'
                  className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-2.5 font-mono text-[11px]"
                />
                <button
                  type="button"
                  disabled={busy || !importText.trim()}
                  data-testid="station-import-submit-btn"
                  onClick={() => {
                    void onImportJson(importText).then(() => setImportText(""));
                  }}
                  className="min-h-[44px] w-full rounded-xl bg-[#0E6B4E] font-extrabold text-white disabled:opacity-45"
                >
                  تحقق واستورد JSON
                </button>
              </div>
            )}

            <div className="border-t border-[#E3D9CB] pt-3">
              <button
                type="button"
                disabled={busy}
                data-testid="station-reset-demo-btn"
                onClick={() => void onResetDemo()}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 font-extrabold text-amber-950 hover:bg-amber-100 disabled:opacity-45"
              >
                <RotateCcw className="h-4 w-4" />
                <span>إعادة ضبط بيانات العرض (مع حفظ أوامر التشغيل الحية)</span>
              </button>
            </div>
          </section>

          {/* 5. Recent Station Event Log (Section 29) */}
          <section className="space-y-2.5 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-black">
                <History className="h-4 w-4 text-[#B87A3D]" />
                <span>سجل أحداث المحطة ({workspace.recentEvents.length})</span>
              </div>
              <span className="text-[10px] font-bold text-[#5C534B]">
                متزامن مع لوحة الإنتاج (10)
              </span>
            </div>

            {workspace.recentEvents.length === 0 ? (
              <p className="py-3 text-center text-[#5C534B]">
                لا توجد أحداث مسجلة في هذه الجلسة بعد.
              </p>
            ) : (
              <div className="max-h-56 space-y-1.5 overflow-y-auto pl-1">
                {workspace.recentEvents.slice(0, 15).map((ev) => (
                  <div
                    key={ev.eventId}
                    className="rounded-xl border border-[#EAE2D6] bg-[#FAF8F5] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2 font-extrabold">
                      <span className="flex items-center gap-1.5">
                        {ev.eventType.startsWith("SCAN_REJECTED") ? (
                          <AlertOctagon className="h-3.5 w-3.5 text-rose-600" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5 text-[#0E6B4E]" />
                        )}
                        <span>{ev.eventLabelAr}</span>
                      </span>
                      {ev.doorCode && (
                        <span dir="ltr" className="font-mono text-[11px] font-black">
                          {ev.doorCode}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[10.5px] text-[#5C534B]">
                      <span>العامل: {ev.operatorName}</span>
                      <span>{formatRiyadhDateTime(ev.timestamp)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. Cross-Screen Links (Section 35 — Demo Tools ONLY, never in operator header!) */}
          <section className="space-y-2 rounded-2xl border-2 border-[#E3D9CB] bg-white p-4">
            <div className="text-sm font-black">روابط الشاشات المرتبطة بالمنصة</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STATION_DEMO_NAV_LINKS.map((link) => (
                <Link
                  key={link.screenCode}
                  href={link.href}
                  className="flex min-h-[44px] items-center justify-between rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-bold text-[#171412] hover:border-[#0E6B4E] hover:text-[#0E6B4E]"
                >
                  <span>{link.labelAr}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
