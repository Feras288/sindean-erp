"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Factory,
  FileCheck2,
  KeyRound,
  Loader2,
  LogOut,
  Play,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { SiteFooter } from "@/components/home/SiteFooter";
import { SiteHeader } from "@/components/home/SiteHeader";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { formatNumber, formatSar } from "@/data/i18n";
import {
  MES_STAGES_ORDER,
  MES_STAGE_METADATA,
  getNextStage,
  type MesStageId,
} from "@/domain/mes/stages";
import type { CustomerMode, Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface DashboardKpis {
  activeBatches: number;
  totalDoorsInPipeline: number;
  qcPassRatePct: number;
  installedBatches: number;
  pendingRfqsCount: number;
  catalogSeriesCount: number;
  pricingTiersCount: number;
}

interface DashboardBatch {
  id: string;
  batchCode: string;
  qrSerial: string;
  productionLine: string;
  roomTag: string;
  doorCount: number;
  currentStage: MesStageId;
  qcLaserPassed: boolean;
  qcDensityKgM3: number | null;
  qcMoisturePct: number | null;
  warrantyActivatedAt: string | null;
  order: {
    orderNumber: string;
    customerName: string;
    companyName: string | null;
    customerTrack: string;
    city: string;
    projectName: string;
    totalDoors: number;
    appliedTierId: string;
    grandTotalSar: number;
    doorSeries: { id: string; sku: string; nameAr: string; nameEn: string };
  };
  latestEvent: {
    stage: MesStageId;
    station: string;
    operatorName: string;
    notesAr: string;
    qcMetric: string | null;
    recordedAt: string;
  } | null;
}

interface DashboardRfq {
  id: string;
  referenceId: string;
  fullName: string;
  companyName: string | null;
  phone: string;
  email: string;
  city: string;
  customerTrack: string;
  estimatedQuantity: number;
  doorModelId: string | null;
  tierId: string;
  estimatedTotalSar: number | null;
  status: string;
  convertedOrderNumber: string | null;
  notes: string | null;
  createdAt: string;
}

const OPERATORS = [
  "م. راشد القحطاني",
  "م. نورة الدوسري",
  "ف. سلمان العتيبي",
  "ف. تركي الحربي",
];

export function MesAdminClient() {
  const platform = useOptionalPlatform();
  const [fallbackLocale, setFallbackLocale] = useState<Locale>("ar");
  const [fallbackMode, setFallbackMode] = useState<CustomerMode>("b2b");

  const locale = platform ? platform.locale : fallbackLocale;
  const mode = platform ? platform.mode : fallbackMode;

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [operatorName, setOperatorName] = useState<string>(OPERATORS[0]!);
  const [pinInput, setPinInput] = useState<string>("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [batches, setBatches] = useState<DashboardBatch[]>([]);
  const [rfqs, setRfqs] = useState<DashboardRfq[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [activeTab, setActiveTab] = useState<"batches" | "rfqs">("batches");
  const [stageFilter, setStageFilter] = useState<"ALL" | MesStageId>("ALL");

  // Stage Advance Modal state
  const [advancingBatch, setAdvancingBatch] = useState<DashboardBatch | null>(
    null
  );
  const [targetStage, setTargetStage] = useState<MesStageId>("EXTRUSION");
  const [stationInput, setStationInput] = useState("");
  const [notesArInput, setNotesArInput] = useState("");
  const [qcMetricInput, setQcMetricInput] = useState("");
  const [qcDensityInput, setQcDensityInput] = useState("705");
  const [qcMoistureInput, setQcMoistureInput] = useState("0.28");
  const [qcPassedInput, setQcPassedInput] = useState(true);
  const [submittingAdvance, setSubmittingAdvance] = useState(false);

  const [convertingRfqId, setConvertingRfqId] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{
    text: string;
    trackCode?: string;
  } | null>(null);

  useEffect(() => {
    document.title =
      locale === "ar"
        ? "لوحة إدارة التصنيع MES | مصنع سنديان"
        : "Factory Floor MES Console | SINDEAN";
  }, [locale]);

  const loadDashboard = useCallback(async () => {
    setLoadingData(true);
    try {
      const res = await fetch("/api/admin/mes/dashboard", {
        cache: "no-store",
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (res.ok && data.ok) {
        setOperatorName(data.operatorName);
        setKpis(data.kpis);
        setBatches(data.batches);
        setRfqs(data.rfqs);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/mes/auth", { cache: "no-store" });
        const data = await res.json();
        if (!active) return;
        if (data.authenticated) {
          setAuthenticated(true);
          setOperatorName(data.operatorName);
          await loadDashboard();
        }
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch("/api/admin/mes/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput, operatorName }),
      });
      if (!res.ok) {
        setAuthError(
          locale === "ar"
            ? "رمز الدخول غير صحيح. (الرمز التجريبي للمصنع: 2026)"
            : "Invalid operator PIN. (Demo factory PIN: 2026)"
        );
        return;
      }
      setAuthenticated(true);
      setPinInput("");
      await loadDashboard();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/mes/auth", { method: "DELETE" });
    setAuthenticated(false);
    setKpis(null);
    setBatches([]);
    setRfqs([]);
  };

  const openAdvanceModal = (batch: DashboardBatch) => {
    const next = getNextStage(batch.currentStage) ?? batch.currentStage;
    const nextMeta = MES_STAGE_METADATA[next];
    setAdvancingBatch(batch);
    setTargetStage(next);
    setStationInput(nextMeta.defaultStation);
    setNotesArInput(
      `اكتمال الانتقال إلى مرحلة ${nextMeta.title.ar} بنجاح واعتماد فحص الجودة للدفعة ${batch.batchCode}.`
    );
    setQcMetricInput(
      next === "LASER_QC"
        ? "Tolerance ±0.11mm | SASO PASS"
        : next === "INSTALLED"
          ? "15-Year Warranty Activated"
          : "Station Verified"
    );
    setQcDensityInput(String(batch.qcDensityKgM3 ?? 708));
    setQcMoistureInput(String(batch.qcMoisturePct ?? 0.28));
    setQcPassedInput(true);
  };

  const handleConfirmAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advancingBatch) return;
    setSubmittingAdvance(true);
    try {
      const res = await fetch(
        `/api/admin/mes/batches/${advancingBatch.id}/advance`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetStage,
            station: stationInput,
            notesAr: notesArInput,
            qcMetric: qcMetricInput,
            qcLaserPassed: qcPassedInput,
            qcDensityKgM3: Number(qcDensityInput) || undefined,
            qcMoisturePct: Number(qcMoistureInput) || undefined,
          }),
        }
      );
      const data = await res.json();
      if (res.ok && data.ok) {
        const trackCode = advancingBatch.qrSerial;
        setAdvancingBatch(null);
        setBannerMessage({
          text:
            locale === "ar"
              ? `تم تحديث الدفعة ${advancingBatch.batchCode} إلى مرحلة "${MES_STAGE_METADATA[targetStage].title.ar}" وحفظ الحدث في PostgreSQL.`
              : `Batch ${advancingBatch.batchCode} advanced to "${MES_STAGE_METADATA[targetStage].title.en}" and persisted to PostgreSQL.`,
          trackCode,
        });
        await loadDashboard();
      }
    } finally {
      setSubmittingAdvance(false);
    }
  };

  const handleConvertRfq = async (rfq: DashboardRfq) => {
    setConvertingRfqId(rfq.id);
    try {
      const res = await fetch(`/api/admin/mes/rfqs/${rfq.id}/convert`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setBannerMessage({
          text:
            locale === "ar"
              ? `تم تحويل عرض السعر ${rfq.referenceId} إلى أمر التصنيع ${data.orderNumber} وتوليد رمز MES QR (${data.qrSerial}) بنجاح.`
              : `Converted RFQ ${rfq.referenceId} into Work Order ${data.orderNumber} with MES QR ${data.qrSerial}.`,
          trackCode: data.qrSerial,
        });
        await loadDashboard();
        setActiveTab("batches");
      }
    } finally {
      setConvertingRfqId(null);
    }
  };

  const filteredBatches =
    stageFilter === "ALL"
      ? batches
      : batches.filter((b) => b.currentStage === stageFilter);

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
        {!authChecked ? (
          <div className="flex min-h-[60vh] items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-bronze-600" />
          </div>
        ) : !authenticated ? (
          /* Operator Authentication Gate */
          <section className="mx-auto max-w-lg px-4 py-16 sm:px-6">
            <div className="rounded-3xl border border-stone-sand bg-white p-8 shadow-xl space-y-6">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-oak-ink text-bronze-400">
                  <Factory className="h-6 w-6" />
                </div>
                <div>
                  <span className="font-mono text-[11px] font-bold text-bronze-700">
                    SINDEAN MES • RIYADH PLANT
                  </span>
                  <h1 className="font-display text-xl font-bold text-oak-ink">
                    {locale === "ar"
                      ? "دخول مشغّلي خطوط الإنتاج (MES)"
                      : "Factory Floor Operator Console Login"}
                  </h1>
                </div>
              </div>

              <p className="text-xs text-oak-muted leading-relaxed">
                {locale === "ar"
                  ? "لوحة التحكم التشغيلية محمية بجلسة مشفرة (HMAC HttpOnly Cookie) لإدارة مراحل الإنتاج، تسجيل الفحص الليزري، وتحويل طلبات الـ RFQ إلى أوامر تصنيع حقيقية في PostgreSQL."
                  : "Protected via HMAC-signed HttpOnly operator session to manage MES stage transitions, laser QC metrics, and RFQ-to-production conversion in PostgreSQL."}
              </p>

              <form
                onSubmit={handleLogin}
                data-testid="mes-login-form"
                className="space-y-4"
              >
                <div>
                  <label
                    htmlFor="mes-operator"
                    className="block text-xs font-bold text-oak-ink mb-1.5"
                  >
                    {locale === "ar" ? "اسم مشرف الخط / المهندس" : "Shift Operator"}
                  </label>
                  <select
                    id="mes-operator"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3.5 py-2.5 text-sm font-semibold text-oak-ink focus:border-bronze-500 focus:outline-none"
                  >
                    {OPERATORS.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="mes-pin"
                    className="block text-xs font-bold text-oak-ink mb-1.5"
                  >
                    {locale === "ar" ? "رمز PIN التشغيلي" : "Operator PIN"}
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-oak-muted" />
                    <input
                      id="mes-pin"
                      data-testid="mes-pin-input"
                      type="password"
                      required
                      dir="ltr"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder="••••"
                      className="w-full rounded-xl border border-stone-sand bg-stone-alabaster py-2.5 ps-10 pe-4 font-mono text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                  <p className="mt-1.5 font-mono text-[11px] text-emerald-industrial">
                    {locale === "ar"
                      ? "رمز التجربة لبيئة التطوير: 2026"
                      : "Local dev operator PIN: 2026"}
                  </p>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700"
                  >
                    {authError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  data-testid="mes-login-submit"
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink py-3.5 text-sm font-bold text-white hover:bg-bronze-600 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {authLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4 text-bronze-400" />
                  )}
                  <span>
                    {locale === "ar"
                      ? "فتح لوحة المصنع MES"
                      : "Enter Factory Console"}
                  </span>
                </button>
              </form>
            </div>
          </section>
        ) : (
          /* Authenticated Factory Floor Console */
          <>
            <section className="bg-oak-ink text-stone-alabaster border-b border-white/10">
              <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-emerald-bright font-mono font-bold">
                      <span className="h-2 w-2 rounded-full bg-emerald-bright animate-pulse" />
                      POSTGRESQL 16 LIVE • {operatorName}
                    </div>
                    <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
                      {locale === "ar"
                        ? "لوحة إدارة خطوط الإنتاج والتتبع (SINDEAN MES)"
                        : "SINDEAN Factory Floor MES Operations Console"}
                    </h1>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href="/track"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                    >
                      <QrCode className="h-3.5 w-3.5 text-bronze-400" />
                      <span>
                        {locale === "ar" ? "بوابة تتبع العملاء" : "Customer Tracker"}
                      </span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => void loadDashboard()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20 cursor-pointer"
                    >
                      <RefreshCw
                        className={cn(
                          "h-3.5 w-3.5",
                          loadingData && "animate-spin"
                        )}
                      />
                      <span>{locale === "ar" ? "تحديث" : "Refresh"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleLogout}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2 text-xs font-bold text-red-200 hover:bg-red-500/25 cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>{locale === "ar" ? "خروج" : "Sign Out"}</span>
                    </button>
                  </div>
                </div>

                {/* Live PostgreSQL KPI Grid */}
                {kpis && (
                  <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {[
                      {
                        val: String(kpis.activeBatches),
                        label: locale === "ar" ? "دفعات MES نشطة" : "MES Batches",
                      },
                      {
                        val: formatNumber(kpis.totalDoorsInPipeline),
                        label:
                          locale === "ar" ? "إجمالي الأبواب بالخط" : "Doors in Pipeline",
                      },
                      {
                        val: `${kpis.qcPassRatePct}%`,
                        label:
                          locale === "ar" ? "نسبة نجاح الفحص الليزري" : "Laser QC Pass",
                      },
                      {
                        val: String(kpis.installedBatches),
                        label:
                          locale === "ar" ? "مشاريع مكتملة (ضمان 15Y)" : "Installed (15Y)",
                      },
                      {
                        val: String(kpis.pendingRfqsCount),
                        label:
                          locale === "ar" ? "طلبات RFQ بانتظار التحويل" : "Pending RFQs",
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-2xl border border-white/10 bg-white/6 p-4"
                      >
                        <div className="font-mono text-2xl font-bold text-bronze-400">
                          {stat.val}
                        </div>
                        <div className="mt-1 text-xs text-stone-sand/85">
                          {stat.label}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Operations Workspace */}
            <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
              {bannerMessage && (
                <div
                  data-testid="mes-action-banner"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-industrial/30 bg-emerald-industrial/10 px-5 py-3.5 text-xs font-semibold text-oak-ink"
                >
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-industrial shrink-0" />
                    <span>{bannerMessage.text}</span>
                  </div>
                  {bannerMessage.trackCode && (
                    <Link
                      href={`/track?code=${encodeURIComponent(bannerMessage.trackCode)}`}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-industrial px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                    >
                      <span>
                        {locale === "ar"
                          ? "معاينة في بوابة التتبع"
                          : "Inspect on /track"}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              )}

              {/* Primary Tabs: MES Batches vs Incoming RFQs */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex rounded-2xl border border-stone-sand bg-white p-1.5 shadow-2xs">
                  <button
                    type="button"
                    data-testid="admin-tab-batches"
                    onClick={() => setActiveTab("batches")}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "batches"
                        ? "bg-oak-ink text-white"
                        : "text-oak-muted hover:text-oak-ink"
                    )}
                  >
                    <Factory className="h-4 w-4" />
                    <span>
                      {locale === "ar"
                        ? `دفعات التصنيع (${batches.length})`
                        : `MES Batches (${batches.length})`}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="admin-tab-rfqs"
                    onClick={() => setActiveTab("rfqs")}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "rfqs"
                        ? "bg-oak-ink text-white"
                        : "text-oak-muted hover:text-oak-ink"
                    )}
                  >
                    <ClipboardList className="h-4 w-4" />
                    <span>
                      {locale === "ar"
                        ? `طلبات عروض الأسعار RFQ (${rfqs.length})`
                        : `Incoming RFQs (${rfqs.length})`}
                    </span>
                  </button>
                </div>

                {activeTab === "batches" && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStageFilter("ALL")}
                      className={cn(
                        "rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer",
                        stageFilter === "ALL"
                          ? "bg-oak-ink text-white"
                          : "border border-stone-sand bg-white text-oak-muted"
                      )}
                    >
                      {locale === "ar" ? "كل المراحل" : "All Stages"}
                    </button>
                    {MES_STAGES_ORDER.map((stage) => (
                      <button
                        key={stage}
                        type="button"
                        onClick={() => setStageFilter(stage)}
                        className={cn(
                          "rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer",
                          stageFilter === stage
                            ? "bg-bronze-500 text-white"
                            : "border border-stone-sand bg-white text-oak-muted hover:text-oak-ink"
                        )}
                      >
                        {MES_STAGE_METADATA[stage].shortTitle[locale]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* TAB 1: MES BATCHES TABLE/CARDS */}
              {activeTab === "batches" && (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {filteredBatches.map((batch) => {
                    const stageMeta = MES_STAGE_METADATA[batch.currentStage];
                    const nextStage = getNextStage(batch.currentStage);

                    return (
                      <div
                        key={batch.id}
                        data-testid={`admin-batch-card-${batch.order.orderNumber}`}
                        className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs space-y-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-bronze-700">
                                {batch.order.orderNumber}
                              </span>
                              <span className="font-mono text-[11px] text-oak-muted">
                                ({batch.batchCode})
                              </span>
                            </div>
                            <h2 className="mt-1 font-display text-base font-bold text-oak-ink">
                              {batch.order.projectName}
                            </h2>
                            <p className="text-xs text-oak-muted">
                              {batch.order.customerName} • {batch.order.city} •{" "}
                              <strong className="font-mono text-oak-ink">
                                {formatNumber(batch.doorCount)}{" "}
                                {locale === "ar" ? "باب" : "doors"}
                              </strong>
                            </p>
                          </div>

                          <span
                            data-testid={`admin-batch-stage-${batch.order.orderNumber}`}
                            className={cn(
                              "shrink-0 rounded-full px-3 py-1 text-[11px] font-bold",
                              batch.currentStage === "INSTALLED"
                                ? "bg-emerald-industrial text-white"
                                : "bg-oak-ink text-white"
                            )}
                          >
                            {stageMeta.shortTitle[locale]}
                          </span>
                        </div>

                        {/* Progress Bar */}
                        <div>
                          <div className="flex justify-between text-[11px] text-oak-muted mb-1">
                            <span>{stageMeta.title[locale]}</span>
                            <span className="font-mono font-bold text-oak-ink">
                              {stageMeta.progressPct}%
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-stone-warm">
                            <div
                              className="h-full rounded-full bg-bronze-500"
                              style={{ width: `${stageMeta.progressPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-stone-alabaster px-3.5 py-2.5 text-[11px]">
                          <span dir="ltr" className="font-mono font-semibold text-oak-ink">
                            {batch.qrSerial}
                          </span>
                          <span className="font-mono text-emerald-industrial font-bold">
                            {batch.qcLaserPassed ? "Laser QC: PASS" : "Laser QC: Pending"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <Link
                            href={`/track?code=${encodeURIComponent(batch.qrSerial)}`}
                            className="inline-flex items-center gap-1 text-xs font-bold text-bronze-700 hover:text-oak-ink"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                            <span>
                              {locale === "ar" ? "عرض بطاقة التتبع" : "Open Tracker"}
                            </span>
                          </Link>

                          <button
                            type="button"
                            data-testid={`advance-btn-${batch.order.orderNumber}`}
                            onClick={() => openAdvanceModal(batch)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-oak-ink px-4 py-2 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>
                              {nextStage
                                ? locale === "ar"
                                  ? `ترقية إلى: ${MES_STAGE_METADATA[nextStage].shortTitle.ar}`
                                  : `Advance to: ${MES_STAGE_METADATA[nextStage].shortTitle.en}`
                                : locale === "ar"
                                  ? "إضافة تحديث / صيانة"
                                  : "Log Event"}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 2: INCOMING RFQS QUEUE */}
              {activeTab === "rfqs" && (
                <div className="overflow-hidden rounded-3xl border border-stone-sand bg-white shadow-xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-stone-warm text-oak-muted">
                        <tr>
                          <th className="px-4 py-3 text-start font-bold">
                            {locale === "ar" ? "المرجع" : "Ref"}
                          </th>
                          <th className="px-4 py-3 text-start font-bold">
                            {locale === "ar" ? "العميل / الشركة" : "Client / Company"}
                          </th>
                          <th className="px-4 py-3 text-start font-bold">
                            {locale === "ar" ? "المدينة" : "City"}
                          </th>
                          <th className="px-4 py-3 text-start font-bold">
                            {locale === "ar" ? "الكمية والشريحة" : "Qty & Tier"}
                          </th>
                          <th className="px-4 py-3 text-start font-bold">
                            {locale === "ar" ? "القيمة التقديرية" : "Est. Total"}
                          </th>
                          <th className="px-4 py-3 text-end font-bold">
                            {locale === "ar" ? "إجراء التصنيع ERP" : "ERP Action"}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-sand/60">
                        {rfqs.map((rfq) => (
                          <tr
                            key={rfq.id}
                            data-testid={`admin-rfq-row-${rfq.referenceId}`}
                            className="hover:bg-stone-alabaster/70"
                          >
                            <td className="px-4 py-3.5 font-mono font-bold text-bronze-700 whitespace-nowrap">
                              {rfq.referenceId}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="font-bold text-oak-ink">
                                {rfq.fullName}
                              </div>
                              <div className="text-[11px] text-oak-muted">
                                {rfq.companyName || rfq.email}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-oak-ink">
                              {rfq.city}
                            </td>
                            <td className="px-4 py-3.5">
                              <span className="font-mono font-bold text-oak-ink">
                                {formatNumber(rfq.estimatedQuantity)}
                              </span>{" "}
                              <span className="rounded-full bg-stone-warm px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-industrial uppercase">
                                {rfq.tierId}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 font-mono font-bold text-oak-ink whitespace-nowrap">
                              {rfq.estimatedTotalSar
                                ? formatSar(rfq.estimatedTotalSar, locale)
                                : "—"}
                            </td>
                            <td className="px-4 py-3.5 text-end">
                              {rfq.convertedOrderNumber ? (
                                <Link
                                  href={`/track?code=${encodeURIComponent(rfq.convertedOrderNumber)}`}
                                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-industrial/15 px-3 py-1.5 font-mono text-[11px] font-bold text-emerald-industrial"
                                >
                                  <FileCheck2 className="h-3.5 w-3.5" />
                                  <span>{rfq.convertedOrderNumber}</span>
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  disabled={convertingRfqId === rfq.id}
                                  data-testid={`convert-rfq-${rfq.referenceId}`}
                                  onClick={() => void handleConvertRfq(rfq)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-oak-ink px-3.5 py-2 text-[11px] font-bold text-white hover:bg-bronze-600 disabled:opacity-50 cursor-pointer"
                                >
                                  {convertingRfqId === rfq.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Factory className="h-3.5 w-3.5 text-bronze-400" />
                                  )}
                                  <span>
                                    {locale === "ar"
                                      ? "تحويل لأمر تصنيع MES"
                                      : "Convert to MES Order"}
                                  </span>
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Advance Batch Stage Modal */}
      {advancingBatch && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="advance-stage-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setAdvancingBatch(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-stone-sand bg-white p-6 sm:p-7 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-stone-sand pb-4">
              <div>
                <span className="font-mono text-xs font-bold text-bronze-700">
                  {advancingBatch.batchCode} • {advancingBatch.order.orderNumber}
                </span>
                <h2 className="mt-0.5 font-display text-lg font-bold text-oak-ink">
                  {locale === "ar"
                    ? "تحديث مرحلة الإنتاج وتسجيل قياسات الجودة"
                    : "Advance Production Stage & Record QC Telemetry"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAdvancingBatch(null)}
                className="rounded-full bg-stone-warm p-1.5 text-oak-ink cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAdvance} className="space-y-4">
              <div>
                <label
                  htmlFor="advance-target-stage"
                  className="block text-xs font-bold text-oak-ink mb-1.5"
                >
                  {locale === "ar" ? "المرحلة المستهدفة" : "Target MES Stage"}
                </label>
                <select
                  id="advance-target-stage"
                  data-testid="advance-target-stage"
                  value={targetStage}
                  onChange={(e) => {
                    const next = e.target.value as MesStageId;
                    setTargetStage(next);
                    setStationInput(MES_STAGE_METADATA[next].defaultStation);
                  }}
                  className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3.5 py-2.5 text-sm font-semibold text-oak-ink"
                >
                  {MES_STAGES_ORDER.map((stage) => (
                    <option key={stage} value={stage}>
                      0{MES_STAGE_METADATA[stage].stepNumber} —{" "}
                      {MES_STAGE_METADATA[stage].title[locale]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-oak-ink mb-1">
                    {locale === "ar" ? "محطة العمل" : "Factory Station"}
                  </label>
                  <input
                    type="text"
                    value={stationInput}
                    onChange={(e) => setStationInput(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs text-oak-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-oak-ink mb-1">
                    {locale === "ar" ? "مؤشر الفحص (QC Tag)" : "QC Telemetry Tag"}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={qcMetricInput}
                    onChange={(e) => setQcMetricInput(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 font-mono text-xs text-oak-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-oak-ink mb-1">
                    {locale === "ar" ? "كثافة البثق (kg/m³)" : "Density (kg/m³)"}
                  </label>
                  <input
                    type="number"
                    min={500}
                    max={950}
                    value={qcDensityInput}
                    onChange={(e) => setQcDensityInput(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 font-mono text-xs text-oak-ink"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-oak-ink mb-1">
                    {locale === "ar" ? "نسبة الرطوبة (%)" : "Moisture (%)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.05}
                    max={5}
                    value={qcMoistureInput}
                    onChange={(e) => setQcMoistureInput(e.target.value)}
                    className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 font-mono text-xs text-oak-ink"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-oak-ink mb-1">
                  {locale === "ar" ? "تقرير المشغّل (يظهر في تتبع العميل)" : "Operator Handover Notes"}
                </label>
                <textarea
                  required
                  rows={2}
                  value={notesArInput}
                  onChange={(e) => setNotesArInput(e.target.value)}
                  className="w-full rounded-xl border border-stone-sand bg-stone-alabaster px-3 py-2 text-xs text-oak-ink"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-oak-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={qcPassedInput}
                  onChange={(e) => setQcPassedInput(e.target.checked)}
                  className="h-4 w-4 accent-emerald-industrial rounded"
                />
                <span>
                  {locale === "ar"
                    ? "اعتماد اجتياز الفحص الليزري SASO لهذه الدفعة"
                    : "Mark SASO Optical Laser QC as PASSED"}
                </span>
              </label>

              <button
                type="submit"
                disabled={submittingAdvance}
                data-testid="confirm-advance-stage-submit"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink py-3.5 text-sm font-bold text-white hover:bg-bronze-600 disabled:opacity-50 cursor-pointer"
              >
                {submittingAdvance ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 text-emerald-bright" />
                )}
                <span>
                  {locale === "ar"
                    ? "تأكيد التحديث وحفظ في قاعدة البيانات"
                    : "Commit Stage Transition to PostgreSQL"}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      <SiteFooter locale={locale} />
    </div>
  );
}
