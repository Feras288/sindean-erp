"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileCheck2,
  History,
  Lock,
  MapPin,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Truck,
  XCircle,
} from "lucide-react";
import {
  DELIVERY_ROLES,
  GATE_STATE_META,
  PERMIT_STATUS_META,
} from "@/domain/delivery/config";
import { isPermitFullyLoaded } from "@/domain/delivery/engine";
import type {
  ComputedDeliveryOrderGate,
  DeliveryAuditEventDto,
  DeliveryPermitDto,
  DeliveryRoleKey,
} from "@/domain/delivery/types";
import {
  formatRiyadhDateTimeAr,
  formatSarMinor,
} from "@/domain/payments/engine";

// ============================================================================
// TAB 1: ELIGIBILITY & DUAL-GATE DELIVERY PERMIT ISSUANCE
// ============================================================================

interface EligibilityTabProps {
  gates: ComputedDeliveryOrderGate[];
  role: DeliveryRoleKey;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onOpenIssuePermit: (orderCode: string) => void;
  onOpenPrintPermit: (permitCode: string) => void;
}

export function EligibilityTab({
  gates,
  role,
  searchQuery,
  onSearchChange,
  onOpenIssuePermit,
  onOpenPrintPermit,
}: EligibilityTabProps) {
  const [filterMode, setFilterMode] = useState<
    "ALL" | "ELIGIBLE" | "BLOCKED_PAYMENT" | "BLOCKED_PRODUCTION"
  >("ALL");
  const perms = DELIVERY_ROLES[role];

  const displayed = gates.filter((g) => {
    if (filterMode === "ELIGIBLE") return g.gateState === "ELIGIBLE_NO_PERMIT";
    if (filterMode === "BLOCKED_PAYMENT") return g.gateState === "BLOCKED_PAYMENT";
    if (filterMode === "BLOCKED_PRODUCTION") {
      return (
        g.gateState === "BLOCKED_NOT_READY" ||
        g.gateState === "BLOCKED_BOTH" ||
        g.gateState === "BLOCKED_HOLD"
      );
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-[#E3D9CB] bg-white p-3.5 text-xs dark:border-stone-800 dark:bg-stone-900">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 text-[#5C534B]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              data-testid="delivery-eligibility-search"
              placeholder="بحث برقم الطلب أو إذن التسليم أو العميل أو المدينة..."
              className="h-9 w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] pr-8 pl-3 text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
          <span className="text-[11px] text-[#5C534B] dark:text-stone-400">
            البوابة المزدوجة مربوطة حياً مع <Link href="/payments" className="font-bold text-[#0E6B4E] hover:underline">الشاشة 15 (المدفوعات)</Link> و<Link href="/production-board" className="font-bold text-[#0E6B4E] hover:underline">الشاشة 10 (الإنتاج)</Link>
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-[#EFE8DE] pt-2.5 dark:border-stone-800">
          {(
            [
              { k: "ALL", l: `الكل (${gates.length})` },
              {
                k: "ELIGIBLE",
                l: `مؤهل للإصدار الآن (${gates.filter((g) => g.gateState === "ELIGIBLE_NO_PERMIT").length})`,
              },
              {
                k: "BLOCKED_PAYMENT",
                l: `محجوز للسداد (${gates.filter((g) => g.gateState === "BLOCKED_PAYMENT").length})`,
              },
              {
                k: "BLOCKED_PRODUCTION",
                l: `غير مكتمل الجاهزية (${gates.filter((g) => g.gateState === "BLOCKED_NOT_READY" || g.gateState === "BLOCKED_BOTH").length})`,
              },
            ] as const
          ).map((opt) => (
            <button
              key={opt.k}
              type="button"
              onClick={() => setFilterMode(opt.k)}
              className={`rounded-xl px-3 py-1.5 font-bold transition cursor-pointer ${
                filterMode === opt.k
                  ? "bg-[#171412] text-white dark:bg-[#0E6B4E]"
                  : "bg-[#FAF8F5] text-[#5C534B] hover:bg-stone-200/70 dark:bg-stone-950 dark:text-stone-300"
              }`}
            >
              {opt.l}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3" data-testid="delivery-gates-list">
        {displayed.map((g) => {
          const c = g.candidate;
          const gateMeta = GATE_STATE_META[g.gateState];
          return (
            <div
              key={c.orderCode}
              data-testid={`gate-card-${c.orderCode}`}
              className={`rounded-2xl border bg-white p-4 shadow-2xs dark:bg-stone-900 ${
                g.canIssuePermitNow
                  ? "border-emerald-400/90 dark:border-emerald-700"
                  : g.gateState === "BLOCKED_PAYMENT"
                    ? "border-rose-300 dark:border-rose-800"
                    : "border-[#E3D9CB] dark:border-stone-800"
              }`}
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/orders/${c.orderCode}`}
                      dir="ltr"
                      className="font-mono text-base font-extrabold text-[#171412] hover:text-[#0E6B4E] hover:underline dark:text-white"
                    >
                      {c.orderCode}
                    </Link>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${gateMeta.badgeClass}`}
                    >
                      {g.canIssuePermitNow ? (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      ) : g.gateState === "DELIVERED" ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      {g.gateLabelAr}
                    </span>
                    {g.permit && (
                      <span
                        dir="ltr"
                        className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-900"
                      >
                        {g.permit.permitCode}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5C534B] dark:text-stone-400">
                    <span>
                      العميل: <strong className="text-[#171412] dark:text-stone-200">{c.customerName}</strong>
                    </span>
                    <span>
                      الملزم بالسداد: <strong className="text-[#171412] dark:text-stone-200">{c.billingPartyName}</strong>
                    </span>
                    <span>المدينة: <strong>{c.city}</strong></span>
                  </div>

                  {/* Live 4-Gate Check Pills */}
                  <div className="flex flex-wrap gap-2 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                        g.doorsGatePassed
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : "border-amber-300 bg-amber-50 text-amber-950"
                      }`}
                    >
                      {g.doorsGatePassed ? "✓" : "✕"} الجاهزية: {c.readyDoors}/{c.totalDoors} ({g.readinessPct}%)
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                        g.qcGatePassed
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : "border-amber-300 bg-amber-50 text-amber-950"
                      }`}
                    >
                      {g.qcGatePassed ? "✓" : "✕"} فحص الجودة النهائي
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 font-bold ${
                        g.paymentGatePassed
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : "border-rose-300 bg-rose-50 text-rose-900"
                      }`}
                    >
                      {g.paymentGatePassed ? "✓" : "✕"} الرصيد المؤكد:{" "}
                      <span dir="ltr" className="font-mono">
                        {formatSarMinor(c.unpaidBalanceMinor)}
                      </span>
                    </span>
                    {c.pendingPaymentsMinor > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-bold text-amber-950">
                        معلق غير مؤكد:{" "}
                        <span dir="ltr" className="font-mono">
                          {formatSarMinor(c.pendingPaymentsMinor)}
                        </span>
                      </span>
                    )}
                  </div>

                  {g.blockingReasonsAr.length > 0 && !g.permit && (
                    <div className="rounded-xl bg-[#FAF8F5] px-3 py-1.5 text-[11px] text-rose-800 dark:bg-stone-950 dark:text-rose-300">
                      <strong>سبب المنع:</strong> {g.blockingReasonsAr.join(" ")}
                    </div>
                  )}
                </div>

                {/* Action Column */}
                <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                  {g.canIssuePermitNow && perms.canIssuePermit && (
                    <button
                      type="button"
                      onClick={() => onOpenIssuePermit(c.orderCode)}
                      data-testid={`issue-permit-btn-${c.orderCode}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#0B553E]"
                    >
                      <FileCheck2 className="h-4 w-4" />
                      إصدار إذن التسليم
                    </button>
                  )}

                  {g.gateState === "BLOCKED_PAYMENT" && (
                    <Link
                      href={`/payments?orderId=${c.orderCode}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-900 hover:bg-rose-100"
                    >
                      استكمال السداد (الشاشة 15)
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  )}

                  {(g.gateState === "BLOCKED_NOT_READY" ||
                    g.gateState === "BLOCKED_BOTH") && (
                    <Link
                      href={`/production-board?orderId=${c.orderCode}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                    >
                      متابعة الإنتاج (الشاشة 10)
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  )}

                  {g.permit && (
                    <button
                      type="button"
                      onClick={() => onOpenPrintPermit(g.permit!.permitCode)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-3.5 py-2 text-xs font-bold text-[#171412] hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950 dark:text-stone-200"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      معاينة الإذن
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ============================================================================
// TAB 2: LOADING QR MANIFEST & DISPATCH SCHEDULING
// ============================================================================

interface DispatchTabProps {
  permits: DeliveryPermitDto[];
  role: DeliveryRoleKey;
  busy: boolean;
  onScanDoor: (permitCode: string, doorCode: string) => Promise<void>;
  onScanAllRemaining: (permitCode: string) => Promise<void>;
  onOpenDispatch: (permitCode: string) => void;
  onOpenPrintPermit: (permitCode: string) => void;
  onCancelPermit: (permitCode: string) => Promise<void>;
}

export function DispatchTab({
  permits,
  role,
  busy,
  onScanDoor,
  onScanAllRemaining,
  onOpenDispatch,
  onOpenPrintPermit,
  onCancelPermit,
}: DispatchTabProps) {
  const [scanInputs, setScanInputs] = useState<Record<string, string>>({});
  const perms = DELIVERY_ROLES[role];

  if (permits.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E3D9CB] bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
        <Truck className="mx-auto h-10 w-10 text-[#B87A3D]" />
        <h3 className="mt-3 text-base font-bold">
          لا توجد أذون تسليم قيد التحميل حالياً
        </h3>
        <p className="mt-1 text-xs text-[#5C534B]">
          أصدر إذن تسليم جديداً من تبويب «أهلية وإصدار الأذون» ليظهر هنا للتحميل ومسح QR.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="dispatch-permits-list">
      {permits.map((p) => {
        const fullyLoaded = isPermitFullyLoaded(p);
        const stMeta = PERMIT_STATUS_META[p.status];
        const scanVal = scanInputs[p.permitCode] ?? "";

        return (
          <div
            key={p.permitCode}
            data-testid={`dispatch-card-${p.permitCode}`}
            className="rounded-2xl border border-[#E3D9CB] bg-white p-5 shadow-2xs dark:border-stone-800 dark:bg-stone-900"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono text-base font-extrabold">
                    {p.permitCode}
                  </span>
                  <Link
                    href={`/orders/${p.orderCode}`}
                    dir="ltr"
                    className="font-mono text-sm font-bold text-[#0E6B4E] hover:underline"
                  >
                    {p.orderCode}
                  </Link>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`} />
                    {stMeta.labelAr}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5C534B] dark:text-stone-400">
                  العميل: <strong>{p.customerName}</strong> · الوجهة: <strong>{p.city}</strong> — {p.siteAddress}
                </p>
              </div>

              <div className="text-left">
                <div className="text-[10px] text-[#5C534B]">تقدم مسح التحميل (QR)</div>
                <div
                  dir="ltr"
                  className={`font-mono text-lg font-extrabold ${
                    fullyLoaded ? "text-[#0E6B4E]" : "text-amber-700"
                  }`}
                >
                  {p.scannedDoorCodes.length} / {p.doorCodes.length}
                </div>
              </div>
            </div>

            {/* Door Manifest Grid */}
            <div className="mt-4 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3.5 dark:border-stone-800 dark:bg-stone-950">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold">بوليصة تحميل وحدات الأبواب (انقر أو امسح رمز QR للتحميل):</span>
                {perms.canScanLoading && !fullyLoaded && (
                  <button
                    type="button"
                    disabled={busy}
                    data-testid={`scan-all-btn-${p.permitCode}`}
                    onClick={() => onScanAllRemaining(p.permitCode)}
                    className="rounded-lg border border-emerald-400 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100"
                  >
                    تأكيد تحميل كل المتبقي ({p.doorCodes.length - p.scannedDoorCodes.length})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {p.doorCodes.map((doorCode) => {
                  const loaded = p.scannedDoorCodes.includes(doorCode);
                  return (
                    <button
                      key={doorCode}
                      type="button"
                      disabled={loaded || !perms.canScanLoading || busy}
                      onClick={() => onScanDoor(p.permitCode, doorCode)}
                      dir="ltr"
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold transition ${
                        loaded
                          ? "border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200"
                          : "border-amber-300 bg-white text-[#171412] hover:border-[#0E6B4E] dark:border-stone-700 dark:bg-stone-900 dark:text-stone-200"
                      }`}
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      {doorCode}
                      <span>{loaded ? "✓ محمّل" : "مسح"}</span>
                    </button>
                  );
                })}
              </div>

              {perms.canScanLoading && !fullyLoaded && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!scanVal.trim()) return;
                    await onScanDoor(p.permitCode, scanVal.trim());
                    setScanInputs((prev) => ({ ...prev, [p.permitCode]: "" }));
                  }}
                  className="mt-3 flex flex-wrap gap-2"
                >
                  <input
                    type="text"
                    dir="ltr"
                    value={scanVal}
                    onChange={(e) =>
                      setScanInputs((prev) => ({
                        ...prev,
                        [p.permitCode]: e.target.value,
                      }))
                    }
                    placeholder="امسح QR أو أدخل DR-000683..."
                    className="min-w-52 flex-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 font-mono text-xs focus:border-[#0E6B4E] focus:outline-none dark:border-stone-700 dark:bg-stone-900"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-xl bg-[#171412] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#2C2723]"
                  >
                    تسجيل المسح
                  </button>
                </form>
              )}
            </div>

            {/* Footer Controls */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DE] pt-3 dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-2">
                {perms.canDispatchTruck && (
                  <button
                    type="button"
                    disabled={!fullyLoaded || busy}
                    data-testid={`open-dispatch-btn-${p.permitCode}`}
                    onClick={() => onOpenDispatch(p.permitCode)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Truck className="h-4 w-4" />
                    {fullyLoaded
                      ? "تعيين السائق وإطلاق الشاحنة"
                      : "أكمل مسح كل الأبواب لإطلاق الشاحنة"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenPrintPermit(p.permitCode)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
                >
                  <Printer className="h-3.5 w-3.5" />
                  طباعة الإذن
                </button>
              </div>
              {perms.canCancelPermit && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onCancelPermit(p.permitCode)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  إلغاء الإذن قبل الانطلاق
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// TAB 3: IN-TRANSIT & FIELD HANDOVER (+ EXCEPTION HANDLING)
// ============================================================================

interface HandoverTabProps {
  inTransitPermits: DeliveryPermitDto[];
  exceptionPermits: DeliveryPermitDto[];
  role: DeliveryRoleKey;
  busy: boolean;
  onOpenHandover: (permitCode: string) => void;
  onOpenException: (permitCode: string) => void;
  onResolveException: (permitCode: string) => Promise<void>;
  onOpenPrintPermit: (permitCode: string) => void;
}

export function HandoverTab({
  inTransitPermits,
  exceptionPermits,
  role,
  busy,
  onOpenHandover,
  onOpenException,
  onResolveException,
  onOpenPrintPermit,
}: HandoverTabProps) {
  const perms = DELIVERY_ROLES[role];
  const combined = [...exceptionPermits, ...inTransitPermits];

  if (combined.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E3D9CB] bg-white px-6 py-12 text-center dark:border-stone-800 dark:bg-stone-900">
        <ClipboardCheck className="mx-auto h-10 w-10 text-[#0E6B4E]" />
        <h3 className="mt-3 text-base font-bold">لا توجد شحنات في الطريق حالياً</h3>
        <p className="mt-1 text-xs text-[#5C534B]">
          أطلق شحنة من تبويب «التحميل وجدولة الشحن» لبدء التتبع والتسليم الميداني.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="handover-permits-list">
      {combined.map((p) => {
        const isException = p.status === "EXCEPTION_HOLD";
        const stMeta = PERMIT_STATUS_META[p.status];

        return (
          <div
            key={p.permitCode}
            data-testid={`handover-card-${p.permitCode}`}
            className={`rounded-2xl border bg-white p-5 shadow-2xs dark:bg-stone-900 ${
              isException
                ? "border-rose-400 dark:border-rose-700"
                : "border-sky-300 dark:border-sky-800"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono text-base font-extrabold">
                    {p.shipmentCode ?? p.permitCode}
                  </span>
                  <span dir="ltr" className="font-mono text-xs font-bold text-[#0E6B4E]">
                    {p.permitCode} · {p.orderCode}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stMeta.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`} />
                    {stMeta.labelAr}
                  </span>
                </div>
                <div className="text-xs text-[#5C534B] dark:text-stone-400">
                  العميل: <strong className="text-[#171412] dark:text-stone-100">{p.customerName}</strong> · المستلم:{" "}
                  <strong>{p.recipientContactName}</strong>{" "}
                  {p.recipientMobile && (
                    <span dir="ltr" className="font-mono">
                      ({p.recipientMobile})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#5C534B] dark:text-stone-400">
                  <MapPin className="h-3.5 w-3.5 text-[#B87A3D]" />
                  <span>
                    {p.city} — {p.siteAddress}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 text-xs dark:border-stone-800 dark:bg-stone-950">
                <div className="font-bold">{p.driverName}</div>
                <div className="text-[11px] text-[#5C534B]">اللوحة: {p.vehiclePlate}</div>
                <div className="mt-1 text-[11px] text-sky-800 dark:text-sky-300">
                  {p.totalDoors} أبواب محمّلة · الانطلاق: {formatRiyadhDateTimeAr(p.dispatchedAt)}
                </div>
              </div>
            </div>

            {isException && p.exceptionNotesAr && (
              <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-950 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 text-rose-600" />
                  عائق ميداني مسجل ({formatRiyadhDateTimeAr(p.exceptionReportedAt)})
                </div>
                <p className="mt-1">{p.exceptionNotesAr}</p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DE] pt-3 dark:border-stone-800">
              <div className="flex flex-wrap items-center gap-2">
                {!isException && perms.canCompleteHandover && (
                  <button
                    type="button"
                    data-testid={`open-handover-btn-${p.permitCode}`}
                    onClick={() => onOpenHandover(p.permitCode)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E]"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    توثيق التسليم الميداني والتوقيع
                  </button>
                )}

                {!isException && perms.canReportException && (
                  <button
                    type="button"
                    onClick={() => onOpenException(p.permitCode)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    تسجيل عائق ميداني
                  </button>
                )}

                {isException && perms.canResolveException && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onResolveException(p.permitCode)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    إعادة تفعيل الشحنة للتسليم
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => onOpenPrintPermit(p.permitCode)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
              >
                <Printer className="h-3.5 w-3.5" />
                إذن التسليم (A4)
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// TAB 4: COMPLETED DELIVERIES ARCHIVE & AUDIT TRAIL
// ============================================================================

interface HistoryTabProps {
  completedPermits: DeliveryPermitDto[];
  auditEvents: DeliveryAuditEventDto[];
  onOpenPrintPermit: (permitCode: string) => void;
  onExportCsv: () => void;
}

export function HistoryTab({
  completedPermits,
  auditEvents,
  onOpenPrintPermit,
  onExportCsv,
}: HistoryTabProps) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <div className="text-xs font-bold">
          أرشيف الشحنات المسلّمة بالكامل ({completedPermits.length}) — جميع وحداتها أُخرجت تلقائياً من لوحة الإنتاج
        </div>
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3.5 py-2 text-xs font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
        >
          <Download className="h-3.5 w-3.5" />
          تصدير السجل CSV
        </button>
      </div>

      {/* Completed Cards */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2" data-testid="completed-deliveries-list">
        {completedPermits.map((p) => (
          <div
            key={p.permitCode}
            data-testid={`delivered-card-${p.permitCode}`}
            className="rounded-2xl border border-teal-300 bg-white p-4 text-xs shadow-2xs dark:border-teal-800 dark:bg-stone-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span dir="ltr" className="font-mono text-sm font-extrabold">
                  {p.permitCode}
                </span>
                <span dir="ltr" className="font-mono font-bold text-[#0E6B4E]">
                  {p.orderCode}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-400 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-900">
                <CheckCircle2 className="h-3.5 w-3.5" />
                تم التسليم · الضمان فعّال
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] text-[#5C534B] dark:text-stone-400">
              <div>العميل: <strong className="text-[#171412] dark:text-stone-200">{p.customerName}</strong></div>
              <div>عدد الأبواب: <strong>{p.totalDoors} أبواب (delivered)</strong></div>
              <div>المستلم الموقّع: <strong className="text-[#0E6B4E]">{p.handoverSignatureName}</strong></div>
              <div>تاريخ التسليم: <strong className="font-mono">{formatRiyadhDateTimeAr(p.deliveredAt)}</strong></div>
            </div>

            {p.handoverNotesAr && (
              <p className="mt-2 rounded-xl bg-[#FAF8F5] px-3 py-1.5 text-[11px] dark:bg-stone-950">
                {p.handoverNotesAr}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE8DE] pt-2.5 dark:border-stone-800">
              <span className="text-[11px] text-[#5C534B]">
                السائق: {p.driverName} ({p.vehiclePlate})
              </span>
              <button
                type="button"
                onClick={() => onOpenPrintPermit(p.permitCode)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-bold hover:bg-stone-100 dark:border-stone-700 dark:bg-stone-950"
              >
                <Printer className="h-3 w-3" />
                طباعة محضر الاستلام
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Audit Log */}
      <div className="rounded-2xl border border-[#E3D9CB] bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex items-center gap-2 text-xs font-bold">
          <History className="h-4 w-4 text-[#B87A3D]" />
          سجل تدقيق أذون التسليم والشحن ({auditEvents.length})
        </div>
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {auditEvents.map((ev) => (
            <div
              key={ev.eventId}
              className="flex flex-col justify-between gap-1 rounded-xl border border-[#EFE8DE] bg-[#FAF8F5] p-3 text-xs sm:flex-row sm:items-center dark:border-stone-800 dark:bg-stone-950"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span dir="ltr" className="font-mono text-[10px] font-bold text-[#99612B]">
                    {ev.eventId}
                  </span>
                  <span className="font-bold">{ev.actorName} ({ev.actorRole})</span>
                  <span dir="ltr" className="font-mono text-[11px] font-bold text-[#0E6B4E]">
                    {ev.orderCode}
                  </span>
                </div>
                <p className="mt-0.5 text-[#3F3833] dark:text-stone-300">
                  {ev.reasonAr}
                </p>
              </div>
              <div className="shrink-0 font-mono text-[11px] text-[#5C534B]">
                {formatRiyadhDateTimeAr(ev.occurredAt)}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
