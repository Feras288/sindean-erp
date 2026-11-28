"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Clock,
  Droplets,
  Factory,
  Gauge,
  Loader2,
  MapPin,
  QrCode,
  ScanLine,
  Search,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { formatNumber, formatSar } from "@/data/i18n";
import {
  MES_STAGES_ORDER,
  MES_STAGE_METADATA,
  getStageIndex,
  type MesStageId,
} from "@/domain/mes/stages";
import type { CustomerMode, Locale } from "@/domain/wpc/types";
import type { TrackingResultDto } from "@/lib/db/mes-repository";
import { cn } from "@/lib/cn";

export interface TrackingSampleItem {
  orderNumber: string;
  batchCode: string;
  qrSerial: string;
  projectName: string;
  city: string;
  totalDoors: number;
  customerTrack: string;
  currentStage: MesStageId;
}

interface TrackPortalClientProps {
  initialCode?: string;
  initialTracking: TrackingResultDto | null;
  initialSamples: TrackingSampleItem[];
}

export function TrackPortalClient({
  initialCode = "",
  initialTracking,
  initialSamples,
}: TrackPortalClientProps) {
  const platform = useOptionalPlatform();
  const [fallbackLocale, setFallbackLocale] = useState<Locale>("ar");
  const [fallbackMode, setFallbackMode] = useState<CustomerMode>("b2c");

  const locale = platform ? platform.locale : fallbackLocale;
  const mode = platform ? platform.mode : fallbackMode;

  const [codeInput, setCodeInput] = useState<string>(
    initialCode || initialTracking?.orderNumber || ""
  );
  const [tracking, setTracking] = useState<TrackingResultDto | null>(
    initialTracking
  );
  const [samples] = useState<TrackingSampleItem[]>(initialSamples);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    document.title =
      locale === "ar"
        ? "تتبع التصنيع الحي MES QR | سنديان SINDEAN"
        : "Live MES QR Manufacturing Tracker | SINDEAN";
  }, [locale]);

  const performLookup = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      setLoading(true);
      setErrorMessage(null);
      setCodeInput(cleaned);

      try {
        const res = await fetch(
          `/api/track?code=${encodeURIComponent(cleaned)}`,
          { cache: "no-store" }
        );
        const data = await res.json();

        if (!res.ok || !data.ok) {
          setTracking(null);
          setErrorMessage(
            locale === "ar"
              ? `لم يتم العثور على أمر تصنيع أو رمز MES QR مطابق للرمز "${cleaned}".`
              : `No manufacturing order or MES QR serial matched "${cleaned}".`
          );
          return;
        }

        setTracking(data.tracking as TrackingResultDto);
      } catch {
        setErrorMessage(
          locale === "ar"
            ? "تعذر الاتصال بخدمة تتبع المصنع. حاول مجدداً."
            : "Could not reach MES tracking service. Please retry."
        );
      } finally {
        setLoading(false);
      }
    },
    [locale]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(codeInput);
  };

  const activeBatch = tracking?.batches[0] ?? null;
  const activeStageIndex = activeBatch
    ? getStageIndex(activeBatch.currentStage)
    : -1;
  const activeStageMeta = activeBatch
    ? MES_STAGE_METADATA[activeBatch.currentStage]
    : null;

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));

  const formatShortDate = (iso: string) =>
    new Intl.DateTimeFormat(locale === "ar" ? "ar-SA" : "en-US", {
      dateStyle: "medium",
    }).format(new Date(iso));

  return (
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen flex flex-col bg-stone-alabaster text-oak-ink"
    >
      <SiteHeader
        locale={locale}
        onToggleLocale={() => {
          if (platform) platform.toggleLocale();
          else setFallbackLocale((p) => (p === "ar" ? "en" : "ar"));
        }}
        mode={mode}
        onChangeMode={(m) => {
          if (platform) platform.setMode(m);
          else setFallbackMode(m);
        }}
        cartDoorCount={platform ? platform.cartSummary.totalDoors : 0}
        cartDiscountPct={
          platform
            ? Math.round(platform.cartSummary.appliedTier.discountRate * 100)
            : 0
        }
        onOpenCart={() => platform?.setCartOpen(true)}
        onJumpToRfq={() => platform?.proceedToRfq()}
      />

      <main className="flex-1">
        {/* Hero Search Band */}
        <section className="bg-oak-ink text-stone-alabaster border-b border-white/10">
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-3">
                <div className="inline-flex items-center gap-2 rounded-full border border-emerald-bright/30 bg-emerald-industrial/20 px-3.5 py-1.5 text-xs font-bold text-emerald-100">
                  <ScanLine className="h-4 w-4 text-emerald-bright" />
                  <span>
                    {locale === "ar"
                      ? "نظام التتبع الصناعي المباشر • SINDEAN ERP / MES"
                      : "LIVE MANUFACTURING EXECUTION SYSTEM • SINDEAN MES QR"}
                  </span>
                </div>
                <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">
                  {locale === "ar"
                    ? "تتبّع تصنيع أبوابك لحظة بلحظة عبر رمز MES QR"
                    : "Track Your WPC Doors Live From Extrusion to Installation"}
                </h1>
                <p className="text-sm sm:text-base text-stone-sand/85 leading-relaxed">
                  {locale === "ar"
                    ? "أدخل رقم الطلب، رقم الدفعة، أو الرقم التسلسلي المحفور بالليزر (QR) للاطلاع على مرحلة الإنتاج، تقارير الفحص الليزري SASO، وشهادة الضمان لمدة 15 سنة."
                    : "Enter your Order Number, Batch Code, or laser-etched door QR serial to inspect live factory stages, SASO optical QC metrics, and your 15-year warranty certificate."}
                </p>
              </div>

              <Link
                href="/admin/mes"
                data-testid="goto-admin-mes-link"
                className="inline-flex shrink-0 items-center gap-2 rounded-2xl border border-bronze-400/40 bg-bronze-500/15 px-4 py-3 text-xs font-bold text-bronze-400 hover:bg-bronze-500/25 transition-colors"
              >
                <Factory className="h-4 w-4" />
                <span>
                  {locale === "ar"
                    ? "بوابة مشغّلي المصنع (MES Console)"
                    : "Factory Floor Console (MES Admin)"}
                </span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            {/* Search Input Form */}
            <form
              onSubmit={handleSearchSubmit}
              className="mt-8 flex flex-col gap-3 sm:flex-row"
            >
              <div className="relative flex-1">
                <QrCode className="pointer-events-none absolute top-1/2 start-4 h-5 w-5 -translate-y-1/2 text-bronze-400" />
                <input
                  type="text"
                  dir="ltr"
                  data-testid="track-code-input"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="SND-ORD-2026-0811  /  MES-RYD-2026-8841  /  SND-QR-2026-8841-A01"
                  className="w-full rounded-2xl border border-white/20 bg-white/10 py-4 ps-12 pe-4 font-mono text-sm text-white placeholder:text-stone-sand/50 focus:border-bronze-400 focus:bg-white/15 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                data-testid="track-search-submit"
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-bronze-500 px-8 py-4 text-sm font-bold text-white hover:bg-bronze-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                <span>
                  {locale === "ar" ? "تتبّع الآن" : "Track Batch"}
                </span>
              </button>
            </form>

            {/* Quick Live Database Sample Chips (QR Simulator) */}
            {samples.length > 0 && (
              <div className="mt-5">
                <p className="text-xs font-semibold text-stone-sand/75 mb-2.5">
                  {locale === "ar"
                    ? "محاكي مسح رمز QR — جرّب تتبع أحد أوامر المصنع الحية من قاعدة البيانات:"
                    : "Quick QR Scan Simulator — inspect live PostgreSQL factory batches:"}
                </p>
                <div className="flex flex-wrap gap-2">
                  {samples.map((sample) => {
                    const isSelected =
                      tracking?.orderNumber === sample.orderNumber;
                    const meta = MES_STAGE_METADATA[sample.currentStage];
                    return (
                      <button
                        key={sample.qrSerial}
                        type="button"
                        data-testid={`sample-track-${sample.orderNumber}`}
                        onClick={() => void performLookup(sample.qrSerial)}
                        className={cn(
                          "inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs transition-all cursor-pointer",
                          isSelected
                            ? "border-bronze-400 bg-bronze-500/20 text-white"
                            : "border-white/12 bg-white/6 text-stone-sand/90 hover:border-white/30 hover:bg-white/10"
                        )}
                      >
                        <span className="font-mono font-bold text-bronze-400">
                          {sample.orderNumber}
                        </span>
                        <span className="hidden sm:inline opacity-80">
                          • {sample.city} ({sample.totalDoors}{" "}
                          {locale === "ar" ? "باب" : "qty"})
                        </span>
                        <span className="rounded-full bg-emerald-industrial/30 px-2 py-0.5 text-[10px] font-bold text-emerald-100">
                          {meta.shortTitle[locale]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Results Workspace */}
        <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          {errorMessage && (
            <div
              role="alert"
              data-testid="track-error-alert"
              className="mb-6 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700"
            >
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {tracking && activeBatch && activeStageMeta && (
            <div data-testid="tracking-result-panel" className="space-y-8">
              {/* Top Order Overview + Scannable QR Card */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Order Summary (8 cols) */}
                <div className="lg:col-span-8 rounded-3xl border border-stone-sand bg-white p-6 sm:p-7 shadow-xs space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-sand/70 pb-5">
                    <div className="flex items-start gap-4">
                      <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-2xl bg-stone-warm border border-stone-sand">
                        <Image
                          src={tracking.doorSeries.image}
                          alt={tracking.doorSeries.nameAr}
                          fill
                          priority
                          sizes="64px"
                          className="object-cover"
                        />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            data-testid="tracked-order-number"
                            className="font-mono text-sm font-bold text-bronze-700"
                          >
                            {tracking.orderNumber}
                          </span>
                          <span className="rounded-full bg-emerald-industrial/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-industrial">
                            {activeStageMeta.title[locale]}
                          </span>
                        </div>
                        <h2 className="mt-1 font-display text-xl font-bold text-oak-ink sm:text-2xl">
                          {tracking.projectName}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-oak-muted">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-bronze-600" />
                            {tracking.city}
                          </span>
                          <span>•</span>
                          <span>{tracking.customerName}</span>
                          {tracking.companyName && (
                            <>
                              <span>•</span>
                              <span className="font-semibold text-oak-ink">
                                {tracking.companyName}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-end">
                      <div className="text-[11px] text-oak-muted">
                        {locale === "ar" ? "نسبة الإنجاز" : "Progress"}
                      </div>
                      <div
                        data-testid="tracked-progress-pct"
                        className="font-mono text-3xl font-bold text-oak-ink"
                      >
                        {activeStageMeta.progressPct}%
                      </div>
                    </div>
                  </div>

                  {/* Specs & Logistics Row */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-2xl bg-stone-alabaster p-3.5">
                      <div className="text-[10px] text-oak-muted">
                        {locale === "ar" ? "السلسلة والكمية" : "Series & Qty"}
                      </div>
                      <div className="mt-1 text-xs font-bold text-oak-ink">
                        {locale === "ar"
                          ? tracking.doorSeries.nameAr.split("—")[0]
                          : tracking.doorSeries.nameEn.split("—")[0]}
                      </div>
                      <div className="font-mono text-xs font-bold text-bronze-700">
                        {formatNumber(tracking.totalDoors)}{" "}
                        {locale === "ar" ? "باب" : "doors"}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-stone-alabaster p-3.5">
                      <div className="text-[10px] text-oak-muted">
                        {locale === "ar" ? "خط الإنتاج (MES)" : "Production Line"}
                      </div>
                      <div
                        dir="ltr"
                        className="mt-1 font-mono text-xs font-bold text-oak-ink text-start"
                      >
                        {activeBatch.productionLine}
                      </div>
                      <div className="font-mono text-[10px] text-oak-muted">
                        {activeBatch.batchCode}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-stone-alabaster p-3.5">
                      <div className="text-[10px] text-oak-muted">
                        {locale === "ar" ? "وسم الغرف/الموقع" : "Site Room Tag"}
                      </div>
                      <div className="mt-1 text-xs font-bold text-oak-ink line-clamp-2">
                        {activeBatch.roomTag}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-stone-alabaster p-3.5">
                      <div className="text-[10px] text-oak-muted">
                        {locale === "ar" ? "موعد التسليم المستهدف" : "Target Delivery"}
                      </div>
                      <div className="mt-1 text-xs font-bold text-oak-ink">
                        {formatShortDate(tracking.targetDeliveryDate)}
                      </div>
                      <div className="font-mono text-[10px] text-emerald-industrial font-semibold">
                        {formatSar(tracking.grandTotalSar, locale)}
                      </div>
                    </div>
                  </div>

                  {/* 7-Stage Visual Production Pipeline */}
                  <div className="pt-2">
                    <div className="flex items-center justify-between text-xs mb-4">
                      <span className="font-bold text-oak-ink">
                        {locale === "ar"
                          ? "مراحل خط التصنيع والتوريد (7 مراحل)"
                          : "7-Stage Manufacturing & Delivery Pipeline"}
                      </span>
                      <span className="font-mono text-[11px] text-oak-muted">
                        {activeStageMeta.stepNumber} / {MES_STAGES_ORDER.length}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-stone-warm mb-5">
                      <div
                        className="h-full rounded-full bg-gradient-to-l from-emerald-industrial to-bronze-500 transition-all duration-500"
                        style={{ width: `${activeStageMeta.progressPct}%` }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                      {MES_STAGES_ORDER.map((stageId, idx) => {
                        const meta = MES_STAGE_METADATA[stageId];
                        const isDone = idx < activeStageIndex;
                        const isCurrent = idx === activeStageIndex;

                        return (
                          <div
                            key={stageId}
                            data-testid={`stage-pill-${stageId}`}
                            className={cn(
                              "rounded-2xl border p-3 text-center transition-all",
                              isCurrent
                                ? "border-oak-ink bg-oak-ink text-white shadow-md ring-2 ring-bronze-400/50"
                                : isDone
                                  ? "border-emerald-industrial/30 bg-emerald-industrial/10 text-oak-ink"
                                  : "border-stone-sand bg-stone-alabaster/60 text-oak-muted"
                            )}
                          >
                            <div className="flex justify-center">
                              {isDone ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-industrial" />
                              ) : isCurrent ? (
                                <span className="h-3.5 w-3.5 rounded-full bg-bronze-400 animate-pulse my-0.5" />
                              ) : (
                                <span className="font-mono text-[11px] font-bold opacity-60">
                                  0{meta.stepNumber}
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 text-[11px] font-bold leading-tight">
                              {meta.shortTitle[locale]}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Right Column: Scannable MES QR Label + Laser QC + 15Y Warranty (4 cols) */}
                <div className="lg:col-span-4 space-y-5">
                  {/* Industrial Scannable MES QR Sticker Card */}
                  <div className="rounded-3xl border border-oak-ink bg-oak-ink p-6 text-white shadow-xl">
                    <div className="flex items-center justify-between text-xs mb-4">
                      <span className="font-bold text-bronze-400">
                        {locale === "ar"
                          ? "بطاقة الهوية الرقمية (MES QR)"
                          : "SINDEAN MES QR IDENTITY"}
                      </span>
                      <span className="font-mono text-[10px] text-emerald-bright">
                        VERIFIED DB
                      </span>
                    </div>

                    <div className="flex items-center gap-4 rounded-2xl bg-stone-alabaster p-3.5 text-oak-ink">
                      <div
                        data-testid="mes-qr-svg"
                        className="h-28 w-28 shrink-0 overflow-hidden rounded-xl border border-stone-sand bg-white p-1 [&>svg]:h-full [&>svg]:w-full"
                        dangerouslySetInnerHTML={{ __html: activeBatch.qrSvg }}
                      />
                      <div className="min-w-0 space-y-1.5">
                        <div className="text-[10px] font-semibold text-oak-muted uppercase">
                          QR Serial
                        </div>
                        <div
                          dir="ltr"
                          data-testid="tracked-qr-serial"
                          className="font-mono text-[11px] font-bold text-oak-ink whitespace-nowrap"
                        >
                          {activeBatch.qrSerial}
                        </div>
                        <div className="text-[10px] text-oak-muted">
                          {tracking.doorSeries.sku} • {tracking.finishCode}
                        </div>
                      </div>
                    </div>

                    {/* Optical Laser QC Metrology Box */}
                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-white/8 p-2.5">
                        <Gauge className="mx-auto h-4 w-4 text-bronze-400" />
                        <div dir="ltr" className="mt-1 font-mono text-xs font-bold">
                          {activeBatch.qcDensityKgM3
                            ? `${activeBatch.qcDensityKgM3}`
                            : "—"}
                        </div>
                        <div className="text-[9px] text-stone-sand/75">
                          kg/m³
                        </div>
                      </div>
                      <div className="rounded-xl bg-white/8 p-2.5">
                        <Droplets className="mx-auto h-4 w-4 text-emerald-bright" />
                        <div dir="ltr" className="mt-1 font-mono text-xs font-bold">
                          {activeBatch.qcMoisturePct !== null
                            ? `${activeBatch.qcMoisturePct}%`
                            : "—"}
                        </div>
                        <div className="text-[9px] text-stone-sand/75">
                          {locale === "ar" ? "الرطوبة" : "Moisture"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white/8 p-2.5">
                        <ShieldCheck
                          className={cn(
                            "mx-auto h-4 w-4",
                            activeBatch.qcLaserPassed
                              ? "text-emerald-bright"
                              : "text-stone-sand/50"
                          )}
                        />
                        <div className="mt-1 font-mono text-[11px] font-bold">
                          {activeBatch.qcLaserPassed ? "PASS" : "QUEUE"}
                        </div>
                        <div className="text-[9px] text-stone-sand/75">
                          Laser QC
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 15-Year Digital Warranty Card */}
                  <div
                    className={cn(
                      "rounded-3xl border p-5 space-y-2.5",
                      activeBatch.warrantyActivatedAt
                        ? "border-emerald-industrial/40 bg-emerald-industrial/10"
                        : "border-stone-sand bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-bold text-oak-ink">
                        <Award
                          className={cn(
                            "h-4 w-4",
                            activeBatch.warrantyActivatedAt
                              ? "text-emerald-industrial"
                              : "text-bronze-600"
                          )}
                        />
                        {locale === "ar"
                          ? "شهادة الضمان المصنعي (15 سنة)"
                          : "15-Year Factory Warranty Certificate"}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-bold",
                          activeBatch.warrantyActivatedAt
                            ? "bg-emerald-industrial text-white"
                            : "bg-stone-warm text-oak-muted"
                        )}
                      >
                        {activeBatch.warrantyActivatedAt
                          ? locale === "ar"
                            ? "مفعّلة"
                            : "ACTIVE"
                          : locale === "ar"
                            ? "تُفعّل عند التركيب"
                            : "PENDING INSTALL"}
                      </span>
                    </div>

                    {activeBatch.warrantyActivatedAt &&
                    activeBatch.warrantyExpiresAt ? (
                      <p className="text-xs text-oak-ink leading-relaxed">
                        {locale === "ar"
                          ? `الضمان الرسمي ساري من ${formatShortDate(activeBatch.warrantyActivatedAt)} حتى ${formatShortDate(activeBatch.warrantyExpiresAt)} ضد الانتفاخ والماء والنمل الأبيض.`
                          : `Official factory warranty active from ${formatShortDate(activeBatch.warrantyActivatedAt)} through ${formatShortDate(activeBatch.warrantyExpiresAt)}.`}
                      </p>
                    ) : (
                      <p className="text-xs text-oak-muted leading-relaxed">
                        {locale === "ar"
                          ? "سيتم تفعيل شهادة الضمان الرقمية تلقائياً لمدة 15 سنة فور توقيع محضر التركيب المعتمد."
                          : "Digital 15-year warranty certificate activates automatically upon certified installation sign-off."}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Immutable Factory Event Audit Trail */}
              <div className="rounded-3xl border border-stone-sand bg-white p-6 sm:p-8 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-sand pb-4 mb-6">
                  <div>
                    <h3 className="font-display text-lg font-bold text-oak-ink">
                      {locale === "ar"
                        ? "السجل الزمني الموثق لمحطات المصنع (MES Audit Log)"
                        : "Immutable Factory Station Audit Log (MES Timeline)"}
                    </h3>
                    <p className="text-xs text-oak-muted mt-0.5">
                      {locale === "ar"
                        ? "كل انتقال بين محطات البثق والـ CNC والفحص الليزري موثق باسم المشغّل ونتيجة القياس."
                        : "Every factory floor handover logged with station ID, operator signature & QC reading."}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-warm px-3 py-1 font-mono text-xs font-bold text-oak-ink">
                    <Clock className="h-3.5 w-3.5 text-bronze-600" />
                    {activeBatch.events.length}{" "}
                    {locale === "ar" ? "أحداث موثقة" : "events"}
                  </span>
                </div>

                <ol
                  data-testid="mes-audit-timeline"
                  className="space-y-4 relative"
                >
                  {[...activeBatch.events].reverse().map((ev, idx) => {
                    const meta = MES_STAGE_METADATA[ev.stage];
                    return (
                      <li
                        key={ev.id}
                        className={cn(
                          "rounded-2xl border p-4 transition-colors",
                          idx === 0
                            ? "border-bronze-400/60 bg-stone-warm/50"
                            : "border-stone-sand bg-stone-alabaster/50"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-oak-ink font-mono text-[11px] font-bold text-white">
                              0{meta.stepNumber}
                            </span>
                            <span className="font-display text-sm font-bold text-oak-ink">
                              {meta.title[locale]}
                            </span>
                            {ev.qcMetric && (
                              <span
                                dir="ltr"
                                className="rounded-full bg-emerald-industrial/12 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-industrial"
                              >
                                {ev.qcMetric}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-oak-muted">
                            {formatDate(ev.recordedAt)}
                          </span>
                        </div>
                        <p className="mt-2 text-xs text-oak-ink leading-relaxed">
                          {locale === "ar" ? ev.notesAr : ev.notesEn}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-oak-muted">
                          <span className="inline-flex items-center gap-1">
                            <Wrench className="h-3 w-3 text-bronze-600" />
                            {ev.station}
                          </span>
                          <span>•</span>
                          <span>
                            {locale === "ar" ? "المسؤول: " : "Operator: "}
                            <strong className="text-oak-ink">
                              {ev.operatorName}
                            </strong>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
        </section>
      </main>

      <SiteFooter locale={locale} />
    </div>
  );
}
