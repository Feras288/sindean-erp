"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Info,
  PackageCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_SANDBOX_CONFIG,
  OPENING_DIRECTION_LABELS,
  SCENARIO_20_DOORS_PRESET,
} from "@/domain/catalog-studio/config";
import {
  calculateSandboxPricing,
  computeFinishStockAvailability,
  evaluateBomForConfig,
  formatBomQty,
  formatSarFromHalala,
  formatSignedSarDeltaFromHalala,
  validateDoorConfiguration,
} from "@/domain/catalog-studio/engine";
import type {
  CatalogSnapshotPayload,
  LiveInventoryMaterialRef,
  SandboxDoorConfig,
} from "@/domain/catalog-studio/types";
import { CatalogDoorPreviewSvg } from "./CatalogDoorPreviewSvg";

interface CatalogSandboxModalProps {
  open: boolean;
  initialModelCode?: string | null;
  draftSnapshot: CatalogSnapshotPayload;
  publishedSnapshot: CatalogSnapshotPayload;
  liveInventoryByMaterialId: Record<string, LiveInventoryMaterialRef>;
  canViewBom: boolean;
  darkMode: boolean;
  onClose: () => void;
}

export function CatalogSandboxModal({
  open,
  initialModelCode = null,
  draftSnapshot,
  publishedSnapshot,
  liveInventoryByMaterialId,
  canViewBom,
  darkMode,
  onClose,
}: CatalogSandboxModalProps) {
  const [cfg, setCfg] = useState<SandboxDoorConfig>(DEFAULT_SANDBOX_CONFIG);

  useEffect(() => {
    if (!open) return;
    if (initialModelCode) {
      setCfg((prev) => ({ ...prev, modelCode: initialModelCode }));
    }
  }, [open, initialModelCode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const activeSnapshot = cfg.usePublishedSource ? publishedSnapshot : draftSnapshot;

  const model = useMemo(
    () => activeSnapshot.models.find((m) => m.code === cfg.modelCode),
    [activeSnapshot.models, cfg.modelCode]
  );
  const finish = useMemo(
    () => activeSnapshot.finishes.find((f) => f.code === cfg.finishCode),
    [activeSnapshot.finishes, cfg.finishCode]
  );
  const lock = useMemo(
    () => activeSnapshot.locks.find((l) => l.code === cfg.lockCode),
    [activeSnapshot.locks, cfg.lockCode]
  );
  const frame = useMemo(
    () =>
      activeSnapshot.framesAndTrims.find(
        (ft) => ft.code === cfg.frameCode && ft.itemKind === "FRAME"
      ),
    [activeSnapshot.framesAndTrims, cfg.frameCode]
  );
  const architrave = useMemo(
    () =>
      activeSnapshot.framesAndTrims.find(
        (ft) => ft.code === cfg.architraveCode && ft.itemKind === "ARCHITRAVE"
      ),
    [activeSnapshot.framesAndTrims, cfg.architraveCode]
  );

  const validation = useMemo(
    () => validateDoorConfiguration(activeSnapshot, cfg, liveInventoryByMaterialId),
    [activeSnapshot, cfg, liveInventoryByMaterialId]
  );

  const pricing = useMemo(
    () => calculateSandboxPricing(activeSnapshot, cfg),
    [activeSnapshot, cfg]
  );

  const bomEval = useMemo(
    () => (canViewBom ? evaluateBomForConfig(activeSnapshot, cfg) : null),
    [activeSnapshot, cfg, canViewBom]
  );

  const finishStock = useMemo(
    () =>
      finish ? computeFinishStockAvailability(finish, liveInventoryByMaterialId) : null,
    [finish, liveInventoryByMaterialId]
  );

  if (!open) return null;

  const framesList = activeSnapshot.framesAndTrims.filter((f) => f.itemKind === "FRAME");
  const architravesList = activeSnapshot.framesAndTrims.filter(
    (f) => f.itemKind === "ARCHITRAVE"
  );

  const cardCls = darkMode
    ? "bg-[#211D1A] border-[#38312A] text-[#F5EFE7]"
    : "bg-white border-[#E4DCD0] text-[#171412]";
  const inputCls = darkMode
    ? "bg-[#151311] border-[#3D352E] text-[#F5EFE7]"
    : "bg-white border-[#D9CEBE] text-[#171412]";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="استوديو معاينة المنتج واختبار احتياج المواد"
    >
      <div
        className={`flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border shadow-2xl ${
          darkMode
            ? "border-[#38312A] bg-[#181513] text-[#F5EFE7]"
            : "border-[#DFD5C6] bg-[#FAF8F5] text-[#171412]"
        }`}
      >
        {/* Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${
            darkMode ? "border-[#342D27] bg-[#201C19]" : "border-[#E3D9CB] bg-white"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#0E6B4E]/15 text-[#0E6B4E] dark:text-emerald-300">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold sm:text-lg">
                استوديو معاينة المنتج واختبار احتياج المواد (Product Preview & BOM Sandbox)
              </h2>
              <p className="text-xs text-[#6B6157] dark:text-[#A89C8E]">
                اختبار حيّ للتكوين والتسعير وقواعد BOM والتوافق — <strong>معاينة فقط بدون حجز أو خصم مخزون</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Source Toggle: Draft vs Published */}
            <div className="inline-flex rounded-xl border border-[#DFD5C6] bg-[#F5EFE6] p-0.5 text-xs dark:border-[#3A332C] dark:bg-[#141210]">
              <button
                type="button"
                onClick={() => setCfg((c) => ({ ...c, usePublishedSource: false }))}
                className={`rounded-lg px-2.5 py-1 font-bold transition ${
                  !cfg.usePublishedSource
                    ? "bg-[#171412] text-white dark:bg-[#D19A5E] dark:text-[#171412]"
                    : "text-[#5C534B] dark:text-[#A89C8E]"
                }`}
              >
                المسودة ({draftSnapshot.versionCode})
              </button>
              <button
                type="button"
                onClick={() => setCfg((c) => ({ ...c, usePublishedSource: true }))}
                className={`rounded-lg px-2.5 py-1 font-bold transition ${
                  cfg.usePublishedSource
                    ? "bg-[#0E6B4E] text-white"
                    : "text-[#5C534B] dark:text-[#A89C8E]"
                }`}
              >
                المنشور ({publishedSnapshot.versionCode})
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#DFD5C6] bg-white text-[#171412] hover:bg-[#F4EEE5] dark:border-[#3A332C] dark:bg-[#26221E] dark:text-[#F5EFE7]"
              aria-label="إغلاق استوديو المعاينة"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Quick Benchmark Scenario Presets */}
        <div
          className={`flex flex-wrap items-center gap-2 border-b px-5 py-2.5 text-xs ${
            darkMode ? "border-[#342D27] bg-[#1C1916]" : "border-[#E6DDD1] bg-[#F5F1EA]"
          }`}
        >
          <span className="font-bold text-[#5C534B] dark:text-[#BDB2A4]">سيناريوهات اختبار سريعة:</span>
          <button
            type="button"
            onClick={() =>
              setCfg((c) => ({ ...SCENARIO_20_DOORS_PRESET, usePublishedSource: c.usePublishedSource }))
            }
            className="rounded-lg border border-[#0E6B4E]/35 bg-[#0E6B4E]/10 px-2.5 py-1 font-bold text-[#0E6B4E] hover:bg-[#0E6B4E]/20 dark:text-emerald-300"
          >
            سيناريو 20 باباً (20 قفل · 80 مفصلة · 108 برواز · 126 م ربر)
          </button>
          <button
            type="button"
            onClick={() =>
              setCfg((c) => ({
                ...DEFAULT_SANDBOX_CONFIG,
                modelCode: "FLAT",
                finishCode: "light_oak",
                lockCode: "LOCK-SPEC",
                frameCode: "FRM-WIDE",
                architraveCode: "TRM-BOTH",
                wallThicknessMm: 200,
                doorCount: 1,
                usePublishedSource: c.usePublishedSource,
              }))
            }
            className="rounded-lg border border-[#B87A3D]/40 bg-[#B87A3D]/10 px-2.5 py-1 font-bold text-[#8F5924] hover:bg-[#B87A3D]/20 dark:text-[#E2B078]"
          >
            مثال التسعير 1,095 ر.س (FLAT + بلوط + قفل خاص + حلق عريض)
          </button>
          <button
            type="button"
            onClick={() =>
              setCfg((c) => ({
                ...DEFAULT_SANDBOX_CONFIG,
                modelCode: "GLASS-S",
                finishCode: "dark_walnut",
                doorCount: 1,
                usePublishedSource: c.usePublishedSource,
              }))
            }
            className="rounded-lg border border-rose-400/50 bg-rose-50 px-2.5 py-1 font-bold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300"
          >
            اختبار مانع التوافق (GLASS-S × جوز داكن)
          </button>
        </div>

        {/* Main Body */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Column 1: Configuration Inputs */}
            <div className="space-y-4 lg:col-span-4">
              <div className={`rounded-2xl border p-4 ${cardCls}`}>
                <h3 className="mb-3 flex items-center gap-1.5 text-sm font-bold">
                  <Sparkles className="h-4 w-4 text-[#B87A3D]" />
                  <span>مدخلات التكوين التجريبي</span>
                </h3>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="mb-1 block font-semibold">موديل الباب</label>
                    <select
                      value={cfg.modelCode}
                      onChange={(e) => setCfg({ ...cfg, modelCode: e.target.value })}
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                    >
                      {activeSnapshot.models.map((m) => (
                        <option key={m.id} value={m.code}>
                          {m.code} — {m.nameAr} ({formatSarFromHalala(m.basePriceHalala)})
                          {m.status === "ARCHIVED" ? " [مؤرشف]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold">لون التشطيب</label>
                    <select
                      value={cfg.finishCode}
                      onChange={(e) => setCfg({ ...cfg, finishCode: e.target.value })}
                      className={`w-full rounded-xl border px-3 py-2 text-xs font-bold ${inputCls}`}
                    >
                      {activeSnapshot.finishes.map((f) => (
                        <option key={f.id} value={f.code}>
                          {f.nameAr} ({f.sku}) — {formatSignedSarDeltaFromHalala(f.priceDeltaHalala)}
                          {f.status === "ARCHIVED" ? " [مؤرشف]" : ""}
                        </option>
                      ))}
                    </select>
                    {finishStock && (
                      <div className="mt-1 flex items-center justify-between text-[11px]">
                        <span className="text-[#6B6157] dark:text-[#A89C8E]">توفر المخزون (شاشة 14):</span>
                        <span
                          className={`font-bold ${
                            finishStock.availableForNewOrders
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {finishStock.statusLabelAr} ({finishStock.available} م²)
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block font-semibold">العرض (مم)</label>
                      <input
                        type="number"
                        dir="ltr"
                        value={cfg.widthMm}
                        onChange={(e) =>
                          setCfg({ ...cfg, widthMm: Number(e.target.value) || 0 })
                        }
                        className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">الارتفاع (مم)</label>
                      <input
                        type="number"
                        dir="ltr"
                        value={cfg.heightMm}
                        onChange={(e) =>
                          setCfg({ ...cfg, heightMm: Number(e.target.value) || 0 })
                        }
                        className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold ${inputCls}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">الجدار (مم)</label>
                      <input
                        type="number"
                        dir="ltr"
                        value={cfg.wallThicknessMm}
                        onChange={(e) =>
                          setCfg({ ...cfg, wallThicknessMm: Number(e.target.value) || 0 })
                        }
                        className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block font-semibold">اتجاه الفتح</label>
                      <select
                        value={cfg.openingDirection}
                        onChange={(e) =>
                          setCfg({
                            ...cfg,
                            openingDirection: e.target.value as SandboxDoorConfig["openingDirection"],
                          })
                        }
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs ${inputCls}`}
                      >
                        {(
                          Object.keys(OPENING_DIRECTION_LABELS) as Array<
                            SandboxDoorConfig["openingDirection"]
                          >
                        ).map((dir) => (
                          <option key={dir} value={dir}>
                            {OPENING_DIRECTION_LABELS[dir].shortAr}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">عدد الأبواب</label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        dir="ltr"
                        value={cfg.doorCount}
                        onChange={(e) =>
                          setCfg({
                            ...cfg,
                            doorCount: Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                          })
                        }
                        className={`w-full rounded-xl border px-2.5 py-2 font-mono text-xs font-bold ${inputCls}`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-semibold">نوع القفل</label>
                    <select
                      value={cfg.lockCode}
                      onChange={(e) => setCfg({ ...cfg, lockCode: e.target.value })}
                      className={`w-full rounded-xl border px-3 py-2 text-xs ${inputCls}`}
                    >
                      {activeSnapshot.locks.map((l) => (
                        <option key={l.id} value={l.code}>
                          {l.nameAr} ({formatSignedSarDeltaFromHalala(l.priceDeltaHalala)})
                          {l.status === "ARCHIVED" ? " [مؤرشف]" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block font-semibold">الحلق</label>
                      <select
                        value={cfg.frameCode}
                        onChange={(e) => setCfg({ ...cfg, frameCode: e.target.value })}
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs ${inputCls}`}
                      >
                        {framesList.map((ft) => (
                          <option key={ft.id} value={ft.code}>
                            {ft.nameAr} ({formatSignedSarDeltaFromHalala(ft.priceDeltaHalala)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block font-semibold">البراويز</label>
                      <select
                        value={cfg.architraveCode}
                        onChange={(e) => setCfg({ ...cfg, architraveCode: e.target.value })}
                        className={`w-full rounded-xl border px-2.5 py-2 text-xs ${inputCls}`}
                      >
                        {architravesList.map((ft) => (
                          <option key={ft.id} value={ft.code}>
                            {ft.nameAr} ({formatSignedSarDeltaFromHalala(ft.priceDeltaHalala)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Validation Engine Panel */}
              <div
                className={`rounded-2xl border p-4 text-xs ${
                  validation.isValid
                    ? "border-emerald-300 bg-emerald-50/80 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                    : "border-rose-400 bg-rose-50/90 text-rose-950 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-200"
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  {validation.isValid ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertOctagon className="h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>{validation.summaryMessageAr}</span>
                </div>
                {validation.issues.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {validation.issues.map((iss, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        {iss.severity === "blocking" ? (
                          <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                        ) : iss.severity === "warning" ? (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                        ) : (
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                        )}
                        <span>{iss.messageAr}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Column 2: Live SVG Door Preview & Pricing Breakdown */}
            <div className="space-y-4 lg:col-span-4">
              <CatalogDoorPreviewSvg
                model={model}
                finish={finish}
                lock={lock}
                frame={frame}
                architrave={architrave}
                widthMm={cfg.widthMm}
                heightMm={cfg.heightMm}
                wallThicknessMm={cfg.wallThicknessMm}
                openingDirection={cfg.openingDirection}
                hasBlockingError={!validation.isValid}
                blockingLabelAr={
                  validation.issues.find((i) => i.severity === "blocking")?.messageAr ?? null
                }
                darkMode={darkMode}
              />

              {/* Pricing Breakdown Card */}
              <div className={`rounded-2xl border p-4 ${cardCls}`}>
                <div className="mb-2.5 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold">
                    <Calculator className="h-4 w-4 text-[#0E6B4E]" />
                    <span>تفصيل التسعير التجريبي</span>
                  </h3>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                    ضريبة 15% مرة واحدة
                  </span>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-[#6B6157] dark:text-[#A89C8E]">السعر الأساسي للموديل ({model?.code})</dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {formatSarFromHalala(pricing.modelBaseHalala)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6B6157] dark:text-[#A89C8E]">فرق لون التشطيب ({finish?.nameAr})</dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {formatSignedSarDeltaFromHalala(pricing.finishDeltaHalala)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6B6157] dark:text-[#A89C8E]">فرق القفل ({lock?.nameAr})</dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {formatSignedSarDeltaFromHalala(pricing.lockDeltaHalala)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6B6157] dark:text-[#A89C8E]">فرق الحلق ({frame?.nameAr})</dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {formatSignedSarDeltaFromHalala(pricing.frameDeltaHalala)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#6B6157] dark:text-[#A89C8E]">فرق البراويز ({architrave?.nameAr})</dt>
                    <dd className="font-mono font-bold" dir="ltr">
                      {formatSignedSarDeltaFromHalala(pricing.architraveDeltaHalala)}
                    </dd>
                  </div>
                  {pricing.sizeSurchargeHalala !== 0 && (
                    <div className="flex justify-between text-amber-800 dark:text-amber-300">
                      <dt>إضافة مقاس خاص (عرض &gt;1000 أو ارتفاع &gt;2200)</dt>
                      <dd className="font-mono font-bold" dir="ltr">
                        {formatSignedSarDeltaFromHalala(pricing.sizeSurchargeHalala)}
                      </dd>
                    </div>
                  )}
                  <div className="my-2 border-t border-[#E6DDD1] pt-2 dark:border-[#38312A]">
                    <div className="flex justify-between font-bold">
                      <dt>سعر الباب قبل الضريبة</dt>
                      <dd className="font-mono" dir="ltr">
                        {formatSarFromHalala(pricing.unitSubtotalHalala)}
                      </dd>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <dt className="text-[#6B6157] dark:text-[#A89C8E]">
                        الإجمالي قبل الضريبة ({pricing.doorCount} باب)
                      </dt>
                      <dd className="font-mono font-bold" dir="ltr">
                        {formatSarFromHalala(pricing.subtotalBeforeVatHalala)}
                      </dd>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <dt className="text-[#6B6157] dark:text-[#A89C8E]">ضريبة القيمة المضافة (15%)</dt>
                      <dd className="font-mono font-bold" dir="ltr">
                        {formatSarFromHalala(pricing.vatHalala)}
                      </dd>
                    </div>
                    <div className="mt-2 flex justify-between rounded-xl bg-[#0E6B4E]/10 px-3 py-2 text-sm font-black text-[#0E6B4E] dark:text-emerald-300">
                      <dt>الإجمالي شامل الضريبة</dt>
                      <dd className="font-mono" dir="ltr">
                        {formatSarFromHalala(pricing.grandTotalHalala)}
                      </dd>
                    </div>
                  </div>
                </dl>
                <p className="mt-2 text-[10px] text-[#7A6F64] dark:text-[#9E9386]">
                  {activeSnapshot.pricingPolicy.illustrativeDisclaimerAr}
                </p>
              </div>
            </div>

            {/* Column 3: Live BOM Testing Studio */}
            <div className="space-y-4 lg:col-span-4">
              <div className={`rounded-2xl border p-4 ${cardCls}`}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-bold">
                    <PackageCheck className="h-4 w-4 text-[#0E6B4E]" />
                    <span>اختبار احتياج المواد (Live BOM)</span>
                  </h3>
                  <span className="rounded-md bg-[#171412]/10 px-2 py-0.5 font-mono text-[11px] font-bold dark:bg-white/10" dir="ltr">
                    {cfg.doorCount} doors
                  </span>
                </div>
                <p className="mb-3 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-[11px] text-sky-950 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-200">
                  معاينة احتياج فورية من المعادلات فقط — <strong>لا تحجز مواد ولا تخصم من المخزون الفعلي</strong>.
                </p>

                {!canViewBom ? (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                    قواعد BOM التفصيلية مخفية لدورك الحالي وفق سياسة صلاحيات سنديان.
                  </div>
                ) : bomEval ? (
                  <div className="overflow-x-auto rounded-xl border border-[#E5DDD1] dark:border-[#38312A]">
                    <table className="w-full border-collapse text-right text-xs">
                      <thead>
                        <tr className={darkMode ? "bg-[#191614] text-[#BDB2A4]" : "bg-[#F6F2EB] text-[#5C534B]"}>
                          <th className="px-2.5 py-2 font-bold">المادة / القاعدة</th>
                          <th className="px-2 py-2 font-bold">الأساسي</th>
                          <th className="px-2 py-2 font-bold">الهالك</th>
                          <th className="px-2 py-2 font-bold">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECE5DA] dark:divide-[#322C26]">
                        {bomEval.aggregated.map((line) => {
                          const mat = activeSnapshot.materials.find(
                            (m) => m.id === line.materialId
                          );
                          const unitKind = mat?.unitKind ?? "CONTINUOUS";
                          const prec = mat?.decimalPrecision ?? 2;
                          return (
                            <tr
                              key={line.materialId}
                              className={
                                line.hasConflict
                                  ? "bg-rose-50 dark:bg-rose-950/30"
                                  : "hover:bg-[#FAF6F0]/60 dark:hover:bg-white/5"
                              }
                            >
                              <td className="px-2.5 py-2">
                                <div className="font-bold">{line.materialNameAr}</div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-[#6B6157] dark:text-[#A89C8E]">
                                  <span className="font-mono" dir="ltr">{line.materialCode}</span>
                                  <span>·</span>
                                  <span>{line.unit}</span>
                                </div>
                                {line.contributingRules.map((cr) => (
                                  <div
                                    key={cr.ruleCode}
                                    className="mt-0.5 font-mono text-[10px] text-[#0E6B4E] dark:text-emerald-400"
                                    dir="ltr"
                                  >
                                    {cr.ruleCode}: {cr.formula}
                                  </div>
                                ))}
                                {line.conflictMessageAr && (
                                  <div className="mt-1 text-[10px] font-bold text-rose-700">
                                    {line.conflictMessageAr}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-2 font-mono font-semibold" dir="ltr">
                                {formatBomQty(line.baseQty, unitKind, prec)}
                              </td>
                              <td className="px-2 py-2 font-mono text-amber-800 dark:text-amber-300" dir="ltr">
                                {formatBomQty(line.wasteQty, unitKind, prec)}
                              </td>
                              <td className="px-2 py-2 font-mono text-sm font-black text-[#0E6B4E] dark:text-emerald-300" dir="ltr">
                                {formatBomQty(line.totalQty, unitKind, prec)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
