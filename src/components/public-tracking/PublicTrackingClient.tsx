"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import {
  PUBLIC_EXPECTED_DATE_UPDATING_AR,
  PUBLIC_LAST_UPDATE_UNAVAILABLE_AR,
} from "@/domain/public-tracking/config";
import {
  formatPublicDateAr,
  formatPublicDateTimeAr,
} from "@/domain/public-tracking/engine";
import type { PublicTrackingApiResponse } from "@/domain/public-tracking/types";
import { PublicDoorGroupsSection } from "./PublicDoorGroupsSection";
import { PublicOrderTimeline } from "./PublicOrderTimeline";
import { PublicTrackingDemoDrawer } from "./PublicTrackingDemoDrawer";
import { PublicTrackingStateCard } from "./PublicTrackingStateCard";

interface PublicTrackingClientProps {
  initialResponse: PublicTrackingApiResponse;
  initialToken: string;
  isDemoMode: boolean;
}

const ORDER_STATUS_TONE_CLASSES: Record<
  "emerald" | "bronze" | "sky" | "amber" | "rose" | "stone",
  string
> = {
  emerald:
    "border-emerald-industrial/30 bg-emerald-industrial/12 text-emerald-industrial",
  bronze: "border-bronze-500/35 bg-bronze-500/12 text-bronze-700",
  sky: "border-sky-300 bg-sky-50 text-sky-900",
  amber: "border-amber-300 bg-amber-50 text-amber-900",
  rose: "border-rose-300 bg-rose-50 text-rose-800",
  stone: "border-stone-300 bg-stone-100 text-stone-800",
};

/**
 * SINDEAN Screen 21 — Public Order Tracking & Customer Delivery Journey (/track)
 *
 * Mobile-First (390px -> 1024px -> 1440px), Zero Login, Zero Admin Chrome,
 * Zero Financials, Zero Internal Factory Secrets, Strictly Token-Gated.
 */
export function PublicTrackingClient({
  initialResponse,
  initialToken,
  isDemoMode,
}: PublicTrackingClientProps) {
  const [data, setData] = useState<PublicTrackingApiResponse>(initialResponse);
  const [activeToken, setActiveToken] = useState<string>(initialToken);

  useEffect(() => {
    setData(initialResponse);
    setActiveToken(initialToken);
  }, [initialResponse, initialToken]);
  const [loading, setLoading] = useState<boolean>(false);
  const [networkErrorAr, setNetworkErrorAr] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showInquiryPreview, setShowInquiryPreview] = useState<boolean>(false);
  const [issuedLiveUrl, setIssuedLiveUrl] = useState<string | null>(null);
  const [toastMessageAr, setToastMessageAr] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessageAr(msg);
  }, []);

  useEffect(() => {
    if (!toastMessageAr) return;
    const t = window.setTimeout(() => setToastMessageAr(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessageAr]);

  const fetchByToken = useCallback(
    async (token: string | null, updateHistory = false) => {
      setLoading(true);
      setNetworkErrorAr(null);
      const nextToken = token?.trim() ?? "";

      try {
        const sp = new URLSearchParams();
        if (nextToken) sp.set("t", nextToken);
        if (isDemoMode) sp.set("demo", "1");

        const queryStr = sp.toString();
        const res = await fetch(
          `/api/public-tracking${queryStr ? `?${queryStr}` : ""}`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as PublicTrackingApiResponse;
        setData(json);
        setActiveToken(nextToken);

        if (updateHistory && typeof window !== "undefined") {
          const nextUrl = queryStr ? `/track?${queryStr}` : "/track";
          window.history.replaceState(null, "", nextUrl);
        }
      } catch {
        setNetworkErrorAr("تعذر تحديث حالة الطلب حالياً. يرجى المحاولة لاحقاً.");
      } finally {
        setLoading(false);
      }
    },
    [isDemoMode]
  );

  const handleCopyText = useCallback(
    async (text: string, key: string) => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
        setCopiedKey(key);
        showToast("تم نسخ نص الرسالة بنجاح.");
        window.setTimeout(() => setCopiedKey(null), 2200);
      } catch {
        showToast("تعذر النسخ التلقائي — يمكنك تحديد النص ونسخه يدوياً.");
      }
    },
    [showToast]
  );

  const runDemoAction = useCallback(
    async (
      actionKey: string,
      body: Record<string, unknown>,
      refreshToken?: string | null
    ) => {
      setBusyAction(actionKey);
      setNetworkErrorAr(null);
      try {
        const res = await fetch("/api/public-tracking/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          messageAr?: string;
          error?: string;
          relativeTrackUrl?: string;
          response?: PublicTrackingApiResponse;
        };

        if (!res.ok || !json.ok) {
          showToast(json.error || "تعذر تنفيذ الإجراء التجريبي.");
          return;
        }

        if (json.relativeTrackUrl) {
          setIssuedLiveUrl(json.relativeTrackUrl);
        }
        if (json.response) {
          setData(json.response);
        } else {
          await fetchByToken(
            refreshToken !== undefined ? refreshToken : activeToken,
            false
          );
        }
        if (json.messageAr) {
          showToast(json.messageAr);
        }
      } catch {
        showToast("تعذر الاتصال بالخادم لتنفيذ الإجراء.");
      } finally {
        setBusyAction(null);
      }
    },
    [activeToken, fetchByToken, showToast]
  );

  const tracking = data.state === "VALID" ? data.tracking : null;
  const lastUpdateFormatted = tracking?.lastPublicUpdateAt
    ? formatPublicDateTimeAr(tracking.lastPublicUpdateAt)
    : null;
  const expectedReadyFormatted = tracking?.expectedReadyAt
    ? formatPublicDateAr(tracking.expectedReadyAt)
    : null;
  const expectedDeliveryFormatted = tracking?.expectedDeliveryAt
    ? formatPublicDateAr(tracking.expectedDeliveryAt)
    : null;

  return (
    <div
      dir="rtl"
      className="min-h-screen bg-stone-alabaster text-oak-ink pb-[max(1.5rem,env(safe-area-inset-bottom))]"
    >
      {/* Subtle architectural top accent line */}
      <div
        className="h-1.5 w-full bg-gradient-to-l from-emerald-industrial via-bronze-500 to-oak-ink"
        aria-hidden="true"
      />

      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        {/* SECTION 1 — Clean Minimal Header (No login, no admin sidebar, no search form) */}
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SindeanLogo variant="dark" />
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-industrial/25 bg-emerald-industrial/10 px-3 py-1 text-xs font-bold text-emerald-industrial">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تتبع طلبك</span>
            </span>

            {tracking ? (
              <button
                type="button"
                onClick={() => void fetchByToken(activeToken, false)}
                disabled={loading}
                data-testid="refresh-tracking-btn"
                aria-label="تحديث الحالة"
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-stone-sand bg-white px-3 py-1 text-xs font-semibold text-oak-ink transition hover:border-bronze-500 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-bronze-600 ${
                    loading ? "animate-spin" : ""
                  }`}
                  aria-hidden="true"
                />
                <span>تحديث الحالة</span>
              </button>
            ) : null}
          </div>
        </header>

        <p className="mb-5 text-sm text-oak-muted">
          {data.factory.factorySubtitleAr}
        </p>

        {/* Optional Demo Controls — STRICTLY mounted only when ?demo=1 */}
        {isDemoMode && data.demoCatalog ? (
          <PublicTrackingDemoDrawer
            currentToken={activeToken}
            scenarios={data.demoCatalog}
            tracking={tracking}
            whatsAppConfigured={data.factory.demoWhatsAppConfigured}
            busyAction={busyAction}
            issuedLiveUrl={issuedLiveUrl}
            onSelectToken={(token) => void fetchByToken(token, true)}
            onAdvanceDoorReady={() =>
              void runDemoAction("advance", {
                action: "DEMO_ADVANCE_DOOR_READY",
                demoToken: activeToken,
              })
            }
            onCompleteAllReady={() =>
              void runDemoAction("complete_ready", {
                action: "DEMO_COMPLETE_ALL_READY",
                demoToken: activeToken,
              })
            }
            onRecordDelivery={() =>
              void runDemoAction("deliver", {
                action: "DEMO_RECORD_DELIVERY",
                demoToken: activeToken,
              })
            }
            onToggleWhatsAppConfig={(configured) =>
              void runDemoAction("toggle_wa", {
                action: "DEMO_TOGGLE_WHATSAPP_CONFIG",
                configured,
              })
            }
            onIssueLiveLink={() =>
              void runDemoAction("issue_live", {
                action: "ISSUE_SECURE_LINK",
                role: "coordinator",
                orderCode: "ORD-2026-0042",
                ttlDays: 30,
                actorName: "أ. ريم الشهري",
              })
            }
            onResetDemo={() => {
              setIssuedLiveUrl(null);
              void runDemoAction("reset", { action: "DEMO_RESET" });
            }}
          />
        ) : null}

        {/* Network Retry Alert */}
        {networkErrorAr ? (
          <div
            role="alert"
            data-testid="network-error-banner"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{networkErrorAr}</span>
            </div>
            <button
              type="button"
              onClick={() => void fetchByToken(activeToken, false)}
              className="cursor-pointer rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : null}

        {/* MAIN CONTENT */}
        <main className="space-y-5">
          {loading && !tracking ? (
            <div
              aria-busy="true"
              data-testid="public-tracking-skeleton"
              className="space-y-4"
            >
              <div className="h-36 animate-pulse rounded-3xl border border-stone-sand bg-white/80" />
              <div className="h-44 animate-pulse rounded-3xl border border-stone-sand bg-white/80" />
              <div className="h-52 animate-pulse rounded-3xl border border-stone-sand bg-white/80" />
            </div>
          ) : data.state !== "VALID" || !tracking ? (
            <PublicTrackingStateCard
              state={data.state === "VALID" ? "INVALID_TOKEN" : data.state}
              titleAr={data.errorTitleAr || "تعذر فتح رابط التتبع"}
              messageAr={
                data.errorMessageAr ||
                "يبدو أن الرابط غير صالح أو لم يعد متاحاً. يمكنك التواصل مع مصنع سنديان للحصول على رابط تتبع جديد."
              }
              factory={data.factory}
              copied={copiedKey === "state_request"}
              onCopyRequestMessage={() =>
                void handleCopyText(
                  data.factory.newLinkRequestMessageAr,
                  "state_request"
                )
              }
            />
          ) : (
            <div className="sindean-fade-in space-y-5" data-testid="public-tracking-valid-view">
              {/* SECTION 2 — Primary Order Information Card */}
              <section
                aria-labelledby="order-summary-heading"
                data-testid="public-order-card"
                className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs sm:p-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-semibold text-oak-muted">
                      رقم الطلب
                    </span>
                    <h1
                      id="order-summary-heading"
                      dir="ltr"
                      data-testid="public-order-id"
                      className="mt-1 font-mono text-2xl font-bold tracking-tight text-oak-ink sm:text-3xl text-start"
                    >
                      {tracking.orderDisplayId}
                    </h1>
                  </div>

                  <span
                    data-testid="public-order-status-badge"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold sm:text-sm ${
                      ORDER_STATUS_TONE_CLASSES[tracking.orderStatusTone]
                    }`}
                  >
                    {tracking.lifecycleState === "DELIVERED" ||
                    tracking.lifecycleState === "READY" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : null}
                    <span>{tracking.orderStatusLabel}</span>
                  </span>
                </div>

                {/* Masked customer + Last documented update */}
                <div className="mt-5 grid grid-cols-1 gap-3 border-t border-stone-sand/80 pt-4 sm:grid-cols-2">
                  <div className="rounded-2xl bg-stone-alabaster px-4 py-3">
                    <span className="block text-[11px] font-semibold text-oak-muted">
                      العميل
                    </span>
                    <span
                      data-testid="public-masked-customer"
                      className="mt-0.5 block font-display text-sm font-bold text-oak-ink sm:text-base"
                    >
                      {tracking.maskedCustomerName}
                    </span>
                  </div>

                  <div className="rounded-2xl bg-stone-alabaster px-4 py-3">
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-oak-muted">
                      <Clock className="h-3.5 w-3.5 text-bronze-600" aria-hidden="true" />
                      <span>آخر تحديث لحالة الطلب</span>
                    </span>
                    <span
                      data-testid="public-last-update"
                      className="mt-0.5 block text-xs font-bold text-oak-ink sm:text-sm"
                    >
                      {lastUpdateFormatted || PUBLIC_LAST_UPDATE_UNAVAILABLE_AR}
                    </span>
                  </div>
                </div>

                {/* Special concise notice for non-standard or delivered orders */}
                {tracking.specialNoticeAr ? (
                  <div
                    data-testid="public-special-notice"
                    className={`mt-4 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs leading-relaxed sm:text-sm ${
                      tracking.lifecycleState === "DELIVERED"
                        ? "border-emerald-industrial/25 bg-emerald-industrial/[0.06] text-emerald-950"
                        : tracking.lifecycleState === "CORRECTION_REQUIRED"
                          ? "border-amber-300 bg-amber-50 text-amber-950"
                          : tracking.lifecycleState === "REJECTED"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : "border-stone-sand bg-stone-warm/60 text-oak-ink"
                    }`}
                  >
                    {tracking.lifecycleState === "DELIVERED" ? (
                      <CheckCircle2
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-industrial"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-bronze-600"
                        aria-hidden="true"
                      />
                    )}
                    <p>{tracking.specialNoticeAr}</p>
                  </div>
                ) : null}
              </section>

              {/* SECTION 3 — 6-Stage Visual Order Journey Timeline */}
              <PublicOrderTimeline timeline={tracking.publicTimeline} />

              {/* SECTION 4 — Door Manufacturing Progress & Grouped Illustrations */}
              {tracking.lifecycleState !== "REJECTED" &&
              tracking.lifecycleState !== "CANCELLED" ? (
                <PublicDoorGroupsSection tracking={tracking} />
              ) : null}

              {/* SECTION 5 — Expected Ready / Delivery Date Card */}
              {tracking.lifecycleState !== "REJECTED" &&
              tracking.lifecycleState !== "CANCELLED" ? (
                <section
                  aria-labelledby="expected-date-heading"
                  data-testid="public-expected-date-card"
                  className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs sm:p-6"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-bronze-400/35 bg-bronze-400/12 text-bronze-700">
                      <CalendarDays className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2
                          id="expected-date-heading"
                          className="font-display text-base font-bold text-oak-ink sm:text-lg"
                        >
                          الموعد المتوقع
                        </h2>
                        {expectedReadyFormatted || expectedDeliveryFormatted ? (
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              tracking.expectedReadyConfidence === "CONFIRMED" ||
                              tracking.expectedDeliveryConfidence === "CONFIRMED"
                                ? "bg-emerald-industrial/12 text-emerald-industrial"
                                : "bg-stone-warm text-oak-muted"
                            }`}
                          >
                            {tracking.expectedReadyConfidence === "CONFIRMED" ||
                            tracking.expectedDeliveryConfidence === "CONFIRMED"
                              ? "مؤكد"
                              : "تقديري"}
                          </span>
                        ) : null}
                      </div>

                      {expectedReadyFormatted || expectedDeliveryFormatted ? (
                        <div className="mt-2.5 space-y-1.5">
                          {expectedReadyFormatted ? (
                            <p
                              data-testid="expected-ready-date"
                              className="text-sm font-bold text-oak-ink sm:text-base"
                            >
                              {tracking.lifecycleState === "READY" ||
                              tracking.lifecycleState === "DELIVERED"
                                ? "تاريخ الجاهزية: "
                                : "الجاهزية المتوقعة: "}
                              <span className="text-emerald-industrial">
                                {expectedReadyFormatted}
                              </span>
                            </p>
                          ) : null}

                          {expectedDeliveryFormatted &&
                          expectedDeliveryFormatted !== expectedReadyFormatted ? (
                            <p
                              data-testid="expected-delivery-date"
                              className="text-sm font-semibold text-oak-ink"
                            >
                              {tracking.lifecycleState === "DELIVERED"
                                ? "تاريخ التسليم الموثق: "
                                : "التسليم المتوقع: "}
                              <span className="text-bronze-700">
                                {expectedDeliveryFormatted}
                              </span>
                            </p>
                          ) : null}

                          <p className="pt-1 text-xs leading-relaxed text-oak-muted">
                            {tracking.expectedDateDisclaimerAr}
                          </p>
                        </div>
                      ) : (
                        <div className="mt-2 space-y-1">
                          <p
                            data-testid="expected-date-updating"
                            className="text-sm font-bold text-oak-ink"
                          >
                            {PUBLIC_EXPECTED_DATE_UPDATING_AR}
                          </p>
                          <p className="text-xs leading-relaxed text-oak-muted">
                            سيظهر التاريخ التقديري للجاهزية فور استكمال الجدولة الإنتاجية المعتمدة.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              ) : null}

              {/* SECTION 6 — Factory WhatsApp Contact Section */}
              <section
                aria-labelledby="whatsapp-contact-heading"
                data-testid="public-whatsapp-section"
                className="rounded-3xl border border-emerald-industrial/25 bg-gradient-to-br from-white via-white to-emerald-industrial/[0.05] p-5 shadow-xs sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2
                      id="whatsapp-contact-heading"
                      className="font-display text-base font-bold text-oak-ink sm:text-lg"
                    >
                      هل لديك استفسار عن طلبك؟
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-oak-muted sm:text-sm">
                      يسعد فريق خدمة العملاء في مصنع سنديان بمساعدتك والإجابة عن استفساراتك.
                    </p>
                  </div>

                  {tracking.whatsAppContact.available &&
                  tracking.whatsAppContact.whatsappUrl ? (
                    <a
                      href={tracking.whatsAppContact.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="whatsapp-contact-link"
                      className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2.5 rounded-2xl bg-emerald-industrial px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
                    >
                      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>تواصل مع المصنع عبر واتساب</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowInquiryPreview(true)}
                      data-testid="whatsapp-unavailable-trigger"
                      className="inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-2xl bg-emerald-industrial px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-800"
                    >
                      <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>تواصل مع المصنع عبر واتساب</span>
                    </button>
                  )}
                </div>

                {/* Unconfigured WhatsApp Notice + Copyable Inquiry Preview (Section 20 & Scenario 18) */}
                {!tracking.whatsAppContact.available ? (
                  <div
                    data-testid="whatsapp-unavailable-box"
                    className={`mt-4 rounded-2xl border p-4 transition ${
                      showInquiryPreview
                        ? "border-amber-300 bg-amber-50/70"
                        : "border-stone-sand bg-stone-alabaster"
                    }`}
                  >
                    <p
                      data-testid="whatsapp-unavailable-message"
                      className="text-xs font-bold text-oak-ink sm:text-sm"
                    >
                      {tracking.whatsAppContact.unavailableNoticeAr}
                    </p>
                    <p className="mt-1 text-xs text-oak-muted">
                      يمكنك معاينة نص الاستفسار الجاهز ونسخه للتواصل المباشر مع المصنع:
                    </p>
                    <div
                      data-testid="whatsapp-inquiry-preview"
                      className="mt-2.5 rounded-xl border border-stone-sand bg-white p-3 text-xs leading-relaxed text-oak-ink sm:text-sm"
                    >
                      {tracking.whatsAppContact.inquiryMessageAr}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            tracking.whatsAppContact.inquiryMessageAr,
                            "order_inquiry"
                          )
                        }
                        data-testid="copy-inquiry-btn"
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-stone-sand bg-white px-4 py-2 text-xs font-bold text-oak-ink transition hover:border-bronze-500 hover:bg-stone-warm/60"
                      >
                        {copiedKey === "order_inquiry" ? (
                          <>
                            <Check
                              className="h-4 w-4 text-emerald-industrial"
                              aria-hidden="true"
                            />
                            <span>تم نسخ نص الاستفسار</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4 text-bronze-600" aria-hidden="true" />
                            <span>نسخ نص الاستفسار</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-stone-sand/80 bg-stone-alabaster/90 px-4 py-2.5 text-xs text-oak-muted">
                    <span
                      data-testid="whatsapp-inquiry-preview"
                      className="min-w-0 flex-1 truncate sm:whitespace-normal"
                    >
                      نص الرسالة الجاهز: «{tracking.whatsAppContact.inquiryMessageAr}»
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText(
                          tracking.whatsAppContact.inquiryMessageAr,
                          "order_inquiry"
                        )
                      }
                      data-testid="copy-inquiry-btn"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg px-2 py-1 font-bold text-bronze-700 hover:bg-stone-warm"
                    >
                      {copiedKey === "order_inquiry" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-industrial" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedKey === "order_inquiry" ? "تم النسخ" : "نسخ"}</span>
                    </button>
                  </div>
                )}
              </section>
            </div>
          )}
        </main>

        {/* SECTION 7 — Minimal Reassuring Footer */}
        <footer className="mt-8 border-t border-stone-sand pt-6 text-center text-xs leading-relaxed text-oak-muted">
          <p className="font-display text-sm font-bold text-oak-ink">
            {data.factory.factoryDisplayName}
          </p>
          <p className="mt-1">
            أبواب WPC بهندسة سعودية دقيقة — الرياض، المملكة العربية السعودية
          </p>
          <p className="mt-1.5 text-[11px] text-oak-muted/90">
            تنويه: التواريخ المتوقعة تقديرية وقد تتغير وفق سير العمل. تعرض هذه الصفحة حالة التتبع العامة فقط حفاظاً على خصوصية طلبك.
          </p>
        </footer>
      </div>

      {/* Zero-layout-shift fixed toast notification */}
      {toastMessageAr ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="public-tracking-toast"
          className="fixed bottom-4 start-4 z-50 max-w-sm rounded-2xl border border-bronze-400/50 bg-oak-ink px-4 py-3 text-xs font-semibold text-stone-alabaster shadow-lg"
        >
          {toastMessageAr}
        </div>
      ) : null}
    </div>
  );
}
