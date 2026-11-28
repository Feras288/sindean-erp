"use client";

import React, { useState } from "react";
import {
  Download,
  FlaskConical,
  Play,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import type { ProductionBoardDoorDto } from "@/domain/production-board/types";
import { STATION_NAME_AR } from "@/domain/quality/config";

interface QualityDemoToolsDrawerProps {
  open: boolean;
  darkMode: boolean;
  busy: boolean;
  canImportJson: boolean;
  canUseDemoTools: boolean;
  reworkDoors: ProductionBoardDoorDto[];
  onClose: () => void;
  onSelectDoor: (doorCode: string) => void;
  onSwitchToAnalytics: () => void;
  onSimulateCompleteRework: (doorCode: string) => Promise<void>;
  onExportJson: () => void;
  onImportJson: (rawJson: string) => Promise<void>;
  onResetDemoData: () => Promise<void>;
}

/**
 * Compact Non-Intrusive Demo Scenarios + JSON Import/Export Drawer (Sections 41 & 42).
 */
export function QualityDemoToolsDrawer({
  open,
  darkMode,
  busy,
  canImportJson,
  canUseDemoTools,
  reworkDoors,
  onClose,
  onSelectDoor,
  onSwitchToAnalytics,
  onSimulateCompleteRework,
  onExportJson,
  onImportJson,
  onResetDemoData,
}: QualityDemoToolsDrawerProps) {
  const [importText, setImportText] = useState("");

  if (!open) return null;

  const panelCls = darkMode
    ? "border-stone-800 bg-[#181512] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const boxCls = darkMode
    ? "border-stone-800 bg-stone-900/75"
    : "border-[#EAE2D6] bg-[#FAF8F5]";

  const handleFileUpload = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      data-testid="quality-demo-tools-drawer"
      role="dialog"
      aria-modal="true"
      aria-label="أدوات العرض والاستيراد والتصدير"
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-xl flex-col border-r shadow-2xl ${panelCls}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-[#B87A3D]" />
            <h2 className="text-base font-black">
              أدوات العرض التجريبي وتبادل JSON
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق أدوات العرض"
            className="rounded-xl p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Quick Scenario Launchers (Section 42 — 15 Scenarios) */}
          <div className={`space-y-2.5 rounded-2xl border p-4 ${boxCls}`}>
            <div className="font-black text-sm">
              اختصارات السيناريوهات التجريبية (1–15)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000531");
                  onClose();
                }}
                className="rounded-xl border border-emerald-400/50 bg-emerald-50/70 p-2.5 text-right font-bold text-emerald-950 hover:border-emerald-600 dark:bg-emerald-950/30 dark:text-emerald-200"
              >
                <div>1 و2 و15 — فحص DR-000531</div>
                <div className="text-[10.5px] opacity-75">
                  قبول سليم / منع الناقص / منع التكرار
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000532");
                  onClose();
                }}
                className="rounded-xl border border-rose-400/50 bg-rose-50/70 p-2.5 text-right font-bold text-rose-950 hover:border-rose-600 dark:bg-rose-950/30 dark:text-rose-200"
              >
                <div>3 و5 و6 — فحص DR-000532</div>
                <div className="text-[10.5px] opacity-75">
                  رفض مقاس للقص / عيبين معاً / تعديل المحطة
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000533");
                  onClose();
                }}
                className="rounded-xl border border-amber-400/50 bg-amber-50/70 p-2.5 text-right font-bold text-amber-950 hover:border-amber-600 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <div>4 — رفض تغليف DR-000533</div>
                <div className="text-[10.5px] opacity-75">
                  مسار يبدأ من التغليف فقط (وليس القص)
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000564");
                  onClose();
                }}
                className="rounded-xl border border-sky-400/50 bg-sky-50/70 p-2.5 text-right font-bold text-sky-950 hover:border-sky-600 dark:bg-sky-950/30 dark:text-sky-200"
              >
                <div>9 — إعادة فحص DR-000564</div>
                <div className="text-[10.5px] opacity-75">
                  المحاولة #2 بعد إتمام إعادة عمل القص
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000566");
                  onClose();
                }}
                className="rounded-xl border border-purple-400/50 bg-purple-50/70 p-2.5 text-right font-bold text-purple-950 hover:border-purple-600 dark:bg-purple-950/30 dark:text-purple-200"
              >
                <div>10 — تكرار فشل DR-000566</div>
                <div className="text-[10.5px] opacity-75">
                  المحاولة #2 لتسجيل دورة إعادة عمل ثانية
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000565");
                  onClose();
                }}
                className="rounded-xl border border-amber-500/60 bg-amber-100/60 p-2.5 text-right font-bold text-amber-950 hover:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <div>8 — حجز جودة DR-000565</div>
                <div className="text-[10.5px] opacity-75">
                  اعتماد خطة إعادة العمل المقترحة وإحالتها
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSelectDoor("DR-000488");
                  onClose();
                }}
                className="rounded-xl border border-stone-400/50 bg-stone-100 p-2.5 text-right font-bold text-stone-900 hover:border-stone-600 dark:bg-stone-800 dark:text-stone-200"
              >
                <div>14 — باب غير مؤهل DR-000488</div>
                <div className="text-[10.5px] opacity-75">
                  لا يزال في الخط الآلي — منع الفحص النهائي
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  onSwitchToAnalytics();
                  onClose();
                }}
                className="rounded-xl border border-[#0E6B4E]/50 bg-[#0E6B4E]/10 p-2.5 text-right font-bold text-[#0E6B4E] hover:border-[#0E6B4E] dark:text-emerald-300"
              >
                <div>11 و12 و13 — تحليلات إعادة العمل</div>
                <div className="text-[10.5px] opacity-75">
                  باريتو + توزيع المحطات + الاتجاه الأسبوعي
                </div>
              </button>
            </div>
          </div>

          {/* Explicit Rework Completion Simulator (Section 39: NEVER silent/automatic!) */}
          {canUseDemoTools && reworkDoors.length > 0 && (
            <div className={`space-y-2.5 rounded-2xl border p-4 ${boxCls}`}>
              <div className="font-black text-sm">
                محاكاة اكتمال إعادة العمل في المحطات (إرجاع لطابور إعادة الفحص)
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                في التشغيل الفعلي تُنفذ إعادة العمل عبر شاشة المحطة (11). هذه
                الأداة التجريبية تحاكي استكمال المحطات وإرجاع الباب لطابور إعادة
                الفحص مع حفظ كل السجلات السابقة.
              </p>
              <div className="space-y-2">
                {reworkDoors.map((d) => (
                  <div
                    key={d.doorCode}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-300/70 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-950"
                  >
                    <div>
                      <span dir="ltr" className="font-mono font-black">
                        {d.doorCode}
                      </span>
                      <span className="mx-1.5 opacity-40">·</span>
                      <span>
                        {d.locationStation
                          ? STATION_NAME_AR[d.locationStation]
                          : "إعادة عمل"}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onSimulateCompleteRework(d.doorCode)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#0E6B4E] px-2.5 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50"
                    >
                      <Play className="h-3 w-3" />
                      <span>إكمال وإرجاع للفحص</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Export & Import JSON (Section 41) */}
          <div className={`space-y-3 rounded-2xl border p-4 ${boxCls}`}>
            <div className="font-black text-sm">
              تصدير واستيراد سجلات الجودة JSON
            </div>
            <button
              type="button"
              onClick={onExportJson}
              data-testid="export-quality-json-btn"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171412] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#2a2521] dark:bg-[#B87A3D] dark:text-[#171412]"
            >
              <Download className="h-4 w-4" />
              <span>تصدير سجلات الجودة JSON</span>
            </button>
            <p className="text-[10.5px] text-stone-500 dark:text-stone-400">
              ملاحظة: يحتوي ملف JSON على البيانات الوصفية للصور فقط (وليس ملفات
              الصور الثنائية المحلية).
            </p>

            {canImportJson && (
              <div className="space-y-2 border-t border-stone-200 pt-3 dark:border-stone-700">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold">
                    استيراد بيانات الإنتاج والجودة JSON
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-bold dark:border-stone-700 dark:bg-stone-950">
                    <Upload className="h-3.5 w-3.5" />
                    <span>اختر ملف JSON</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => {
                        handleFileUpload(e.target.files?.[0] ?? null);
                        e.target.value = "";
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  data-testid="quality-import-json-textarea"
                  placeholder='{"schemaVersion":"1.0.0","updatedDoorUnits":[...]}'
                  dir="ltr"
                  className="w-full rounded-xl border border-stone-300 bg-white p-2.5 font-mono text-[11px] dark:border-stone-700 dark:bg-stone-950"
                />
                <button
                  type="button"
                  disabled={busy || !importText.trim()}
                  data-testid="quality-import-json-submit"
                  onClick={() => void onImportJson(importText)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#0E6B4E] bg-[#0E6B4E]/10 px-4 py-2 text-xs font-extrabold text-[#0E6B4E] disabled:opacity-50 dark:text-emerald-300"
                >
                  <Upload className="h-4 w-4" />
                  <span>التحقق واستيراد البيانات</span>
                </button>
              </div>
            )}
          </div>

          {/* Reset Demo Data */}
          {canUseDemoTools && (
            <button
              type="button"
              disabled={busy}
              data-testid="quality-reset-demo-btn"
              onClick={() => void onResetDemoData()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/60 bg-rose-50 px-4 py-2.5 text-xs font-extrabold text-rose-800 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
            >
              <RotateCcw className="h-4 w-4" />
              <span>إعادة ضبط بيانات العرض التجريبي (مع حفظ الأوامر الحية)</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
