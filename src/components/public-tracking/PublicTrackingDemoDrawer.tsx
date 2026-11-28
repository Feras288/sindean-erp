"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  MessageCircle,
  RotateCcw,
  SlidersHorizontal,
  Truck,
} from "lucide-react";
import type {
  PublicTrackingDemoScenarioOption,
  PublicTrackingViewDto,
} from "@/domain/public-tracking/types";

interface PublicTrackingDemoDrawerProps {
  currentToken: string;
  scenarios: PublicTrackingDemoScenarioOption[];
  tracking: PublicTrackingViewDto | null;
  whatsAppConfigured: boolean;
  busyAction: string | null;
  issuedLiveUrl: string | null;
  onSelectToken: (token: string | null) => void;
  onAdvanceDoorReady: () => void;
  onCompleteAllReady: () => void;
  onRecordDelivery: () => void;
  onToggleWhatsAppConfig: (configured: boolean) => void;
  onIssueLiveLink: () => void;
  onResetDemo: () => void;
}

/**
 * Hidden-by-default Demo & QA Scenario Controls — ONLY rendered when `?demo=1` is present (Section 31).
 * Never part of the standard customer experience, and NEVER accesses financial data.
 */
export function PublicTrackingDemoDrawer({
  currentToken,
  scenarios,
  tracking,
  whatsAppConfigured,
  busyAction,
  issuedLiveUrl,
  onSelectToken,
  onAdvanceDoorReady,
  onCompleteAllReady,
  onRecordDelivery,
  onToggleWhatsAppConfig,
  onIssueLiveLink,
  onResetDemo,
}: PublicTrackingDemoDrawerProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <aside
      aria-label="أدوات العرض التجريبي لصفحة التتبع"
      data-testid="public-tracking-demo-panel"
      className="mb-5 rounded-3xl border border-bronze-400/50 bg-oak-ink p-4 text-stone-alabaster shadow-md sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-bronze-500/20 text-bronze-400">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold text-white">
                أدوات العرض التجريبي (وضع المعاينة demo=1)
              </span>
              <span className="rounded-full bg-bronze-500/25 px-2 py-0.5 font-mono text-[10px] font-bold text-bronze-300">
                DEMO ONLY
              </span>
            </div>
            <p className="text-[11px] text-stone-sand/80">
              مخفية افتراضياً عن العميل — لتبديل السيناريوهات واختبار الجاهزية والتسليم وواتساب والروابط المشفرة.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
        >
          <span>{expanded ? "طي اللوحة" : "إظهار الأدوات"}</span>
          {expanded ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded ? (
        <div className="mt-4 space-y-4 border-t border-white/10 pt-4">
          {/* Scenario Switcher Chips */}
          <div>
            <p className="mb-2 text-[11px] font-bold text-bronze-300">
              اختر سيناريو رابط التتبع:
            </p>
            <div className="flex flex-wrap gap-2">
              {scenarios.map((sc) => {
                const active = currentToken === sc.demoToken;
                return (
                  <button
                    key={sc.scenarioKey}
                    type="button"
                    data-testid={`demo-scenario-${sc.scenarioKey}`}
                    onClick={() => onSelectToken(sc.demoToken)}
                    disabled={busyAction !== null}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs transition ${
                      active
                        ? "border-bronze-400 bg-bronze-500/25 font-bold text-white"
                        : "border-white/15 bg-white/5 text-stone-sand hover:bg-white/12"
                    }`}
                  >
                    <span>{sc.labelAr}</span>
                    <span className="ms-1.5 rounded-md bg-black/30 px-1.5 py-0.5 text-[10px] text-bronze-300">
                      {sc.badgeAr}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                data-testid="demo-scenario-missing"
                onClick={() => onSelectToken(null)}
                disabled={busyAction !== null}
                className={`cursor-pointer rounded-xl border px-3 py-1.5 text-xs transition ${
                  !currentToken
                    ? "border-bronze-400 bg-bronze-500/25 font-bold text-white"
                    : "border-white/15 bg-white/5 text-stone-sand hover:bg-white/12"
                }`}
              >
                فتح دون رمز تتبع
              </button>
            </div>
          </div>

          {/* Interactive Simulation Controls */}
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
            {tracking?.canSimulateDemoProgress ? (
              <>
                <button
                  type="button"
                  data-testid="demo-advance-door-btn"
                  disabled={busyAction !== null || tracking.inProgressDoors === 0}
                  onClick={onAdvanceDoorReady}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-industrial px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>اجتياز باب للجودة ← جاهز (+1)</span>
                </button>

                <button
                  type="button"
                  data-testid="demo-complete-ready-btn"
                  disabled={
                    busyAction !== null ||
                    tracking.overallStage === "READY" ||
                    tracking.overallStage === "DELIVERED"
                  }
                  onClick={onCompleteAllReady}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>إكمال جاهزية كل الأبواب</span>
                </button>

                <button
                  type="button"
                  data-testid="demo-record-delivery-btn"
                  disabled={
                    busyAction !== null ||
                    tracking.overallStage !== "READY"
                  }
                  onClick={onRecordDelivery}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>توثيق حدث تسليم فعلي</span>
                </button>
              </>
            ) : null}

            <button
              type="button"
              data-testid="demo-toggle-whatsapp-btn"
              disabled={busyAction !== null}
              onClick={() => onToggleWhatsAppConfig(!whatsAppConfigured)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/8 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-bright" aria-hidden="true" />
              <span>
                {whatsAppConfigured
                  ? "واتساب المصنع: مُهيأ (إلغاء التهيئة)"
                  : "واتساب المصنع: غير مُهيأ (تفعيل للاختبار)"}
              </span>
            </button>

            <button
              type="button"
              data-testid="demo-issue-csprng-btn"
              disabled={busyAction !== null}
              onClick={onIssueLiveLink}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-bronze-400/40 bg-bronze-500/15 px-3 py-2 text-xs font-semibold text-bronze-200 transition hover:bg-bronze-500/25"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إصدار رابط CSPRNG مشفر لـ ORD-2026-0042</span>
            </button>

            <button
              type="button"
              data-testid="demo-reset-btn"
              disabled={busyAction !== null}
              onClick={onResetDemo}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-stone-sand transition hover:bg-white/15"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إعادة ضبط العرض</span>
            </button>
          </div>

          {issuedLiveUrl ? (
            <div
              data-testid="demo-issued-link-banner"
              className="rounded-2xl border border-emerald-400/35 bg-emerald-950/50 p-3 text-xs text-emerald-100"
            >
              <p className="font-bold">
                تم إصدار رابط تتبع عشوائي حقيقي (192-bit CSPRNG) وحفظ بصمته SHA-256 فقط في قاعدة البيانات:
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <code
                  dir="ltr"
                  className="block max-w-full overflow-x-auto rounded-lg bg-black/40 px-2.5 py-1 font-mono text-[11px] text-emerald-200"
                >
                  {issuedLiveUrl}
                </code>
                <a
                  href={`${issuedLiveUrl}&demo=1`}
                  className="shrink-0 rounded-lg bg-emerald-industrial px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  فتح الرابط الصادر
                </a>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
