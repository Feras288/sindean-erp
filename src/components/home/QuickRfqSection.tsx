"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Loader2,
  Send,
} from "lucide-react";
import { SAUDI_CITIES } from "@/data/catalog";
import { UI_COPY } from "@/data/i18n";
import { resolvePricingTier } from "@/domain/wpc/pricing-engine";
import type { CartItem, CustomerTrack, Locale } from "@/domain/wpc/types";

interface QuickRfqSectionProps {
  locale: Locale;
  prefillTrack: CustomerTrack;
  prefillQuantity: number;
  prefillDoorId: string;
  prefillNotes: string;
  prefillIncludeInstallation: boolean;
  cartItems: CartItem[];
}

interface RfqSuccessState {
  referenceId: string;
  tierName: { ar: string; en: string };
  discountPercentage: number;
  estimatedQuantity: number;
}

export function QuickRfqSection({
  locale,
  prefillTrack,
  prefillQuantity,
  prefillDoorId,
  prefillNotes,
  prefillIncludeInstallation,
  cartItems,
}: QuickRfqSectionProps) {
  const t = UI_COPY[locale];

  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState<string>(SAUDI_CITIES[0].ar);
  const [customerTrack, setCustomerTrack] =
    useState<CustomerTrack>(prefillTrack);
  const [estimatedQuantity, setEstimatedQuantity] =
    useState<number>(prefillQuantity);
  const [notes, setNotes] = useState<string>(prefillNotes);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [success, setSuccess] = useState<RfqSuccessState | null>(null);

  useEffect(() => {
    setCustomerTrack(prefillTrack);
  }, [prefillTrack]);

  useEffect(() => {
    setEstimatedQuantity(prefillQuantity);
  }, [prefillQuantity]);

  useEffect(() => {
    if (prefillNotes) {
      setNotes(prefillNotes);
    }
  }, [prefillNotes]);

  const effectiveTotalDoors =
    cartItems.length > 0
      ? cartItems.reduce((sum, i) => sum + i.quantity, 0)
      : estimatedQuantity;
  const previewTier = resolvePricingTier(Math.max(1, effectiveTotalDoors));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/rfq", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          companyName,
          phone,
          email,
          city,
          customerTrack,
          estimatedQuantity: Math.max(1, effectiveTotalDoors),
          doorModelId: prefillDoorId,
          notes,
          includeInstallation: prefillIncludeInstallation,
          cartSnapshot:
            cartItems.length > 0
              ? cartItems.map((item) => ({
                  doorId: item.doorId,
                  quantity: item.quantity,
                  finishId: item.finishId,
                  coreId: item.coreId,
                  dimensionId: item.dimensionId,
                  frameId: item.frameId,
                }))
              : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const firstFieldError = data?.fieldErrors
          ? Object.values(data.fieldErrors).flat()[0]
          : null;
        setErrorMessage(
          typeof firstFieldError === "string"
            ? firstFieldError
            : locale === "ar"
              ? "يرجى التحقق من جميع الحقول المطلوبة وإعادة المحاولة."
              : "Please review all required fields and try again."
        );
        return;
      }

      setSuccess({
        referenceId: data.referenceId,
        tierName: data.tier.name,
        discountPercentage: data.tier.discountPercentage,
        estimatedQuantity: data.estimatedQuantity,
      });
    } catch {
      setErrorMessage(
        locale === "ar"
          ? "حدث خطأ في الاتصال بالخادم. يرجى المحاولة مرة أخرى."
          : "Network error submitting your request. Please retry."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="rfq-section"
      className="py-16 sm:py-24 bg-stone-alabaster"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden rounded-[2rem] border border-stone-sand bg-white shadow-xl">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Info Rail (5 cols) */}
            <div className="lg:col-span-5 bg-oak-ink p-8 sm:p-10 text-stone-alabaster flex flex-col justify-between">
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full bg-bronze-500/20 border border-bronze-400/30 px-3.5 py-1.5 text-xs font-bold text-bronze-400">
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>{t.rfq.eyebrow}</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-white sm:text-3xl leading-snug">
                  {t.rfq.title}
                </h2>
                <p className="text-sm leading-relaxed text-stone-sand/85">
                  {t.rfq.subtitle}
                </p>

                {/* Matched Tier Live Preview */}
                <div className="mt-6 rounded-2xl border border-white/12 bg-white/6 p-4 space-y-2">
                  <div className="text-xs text-stone-sand/75">
                    {t.rfq.tierDetectedLabel}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-white">
                      {previewTier.name[locale]}
                    </span>
                    <span className="rounded-full bg-emerald-industrial px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                      {previewTier.discountRate > 0
                        ? `-${Math.round(previewTier.discountRate * 100)}%`
                        : "B2C"}
                    </span>
                  </div>
                  {cartItems.length > 0 && (
                    <div className="flex items-center gap-2 pt-1 text-xs text-emerald-100">
                      <ClipboardCheck className="h-4 w-4 text-emerald-bright shrink-0" />
                      <span>
                        {t.rfq.cartAttachedNote} ({cartItems.length}{" "}
                        {locale === "ar"
                          ? "موديل /"
                          : cartItems.length === 1
                            ? "item /"
                            : "items /"}{" "}
                        {effectiveTotalDoors}{" "}
                        {locale === "ar"
                          ? "باب"
                          : effectiveTotalDoors === 1
                            ? "door"
                            : "doors"}
                        )
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-8 border-t border-white/12 pt-6 space-y-2 text-xs text-stone-sand/80">
                <p>
                  {locale === "ar"
                    ? "مكتب المبيعات الهندسية (الرياض): 9200-SINDEAN"
                    : "Engineering Sales Desk (Riyadh): 9200-SINDEAN"}
                </p>
                <p className="font-mono text-bronze-400">
                  b2b-desk@sindean.sa • ZATCA Compliant
                </p>
              </div>
            </div>

            {/* Right Interactive Form (7 cols) */}
            <div className="lg:col-span-7 p-8 sm:p-10">
              {success ? (
                <div
                  data-testid="rfq-success-card"
                  className="flex h-full flex-col items-center justify-center text-center py-8 space-y-5"
                >
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-industrial/15 text-emerald-industrial">
                    <CheckCircle2 className="h-9 w-9" />
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-display text-2xl font-bold text-oak-ink">
                      {t.rfq.successTitle}
                    </h3>
                    <p className="text-sm text-oak-muted">
                      {locale === "ar"
                        ? "تم تحويل طلبك مباشرة إلى مهندس مبيعات سنديان وإدراجه ضمن مسار التسعير المتدرج."
                        : "Your inquiry has been routed to a SINDEAN sales engineer with your tiered pricing profile."}
                    </p>
                  </div>

                  <div className="w-full max-w-md rounded-2xl border border-stone-sand bg-stone-alabaster p-5 space-y-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted">{t.rfq.referenceLabel}</span>
                      <span
                        data-testid="rfq-reference-id"
                        className="font-mono font-bold text-oak-ink"
                      >
                        {success.referenceId}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted">
                        {t.rfq.tierDetectedLabel}
                      </span>
                      <span className="font-semibold text-emerald-industrial">
                        {success.tierName[locale]} (
                        {success.discountPercentage > 0
                          ? `-${success.discountPercentage}%`
                          : "B2C"}
                        )
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-oak-muted">
                        {locale === "ar"
                          ? "الكمية الإجمالية (أبواب)"
                          : "Total Quantity (Doors)"}
                      </span>
                      <span className="font-mono font-bold text-oak-ink">
                        {success.estimatedQuantity}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSuccess(null);
                      setFullName("");
                      setPhone("");
                      setEmail("");
                    }}
                    className="rounded-xl border border-stone-sand px-5 py-2.5 text-xs font-semibold text-oak-ink hover:border-bronze-500 cursor-pointer"
                  >
                    {t.rfq.newRequestBtn}
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  data-testid="rfq-form"
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="rfq-full-name"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.fullName}
                      </label>
                      <input
                        id="rfq-full-name"
                        required
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={
                          locale === "ar" ? "مثال: م. خالد العتيبي" : "e.g. Eng. Khalid Al-Otaibi"
                        }
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rfq-company"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.companyName}
                      </label>
                      <input
                        id="rfq-company"
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder={
                          locale === "ar"
                            ? "شركة بناء / مكتب هندسي / معرض"
                            : "Contracting Co. / Developer / Showroom"
                        }
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rfq-phone"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.phone}
                      </label>
                      <input
                        id="rfq-phone"
                        required
                        type="tel"
                        dir="ltr"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+966 5X XXX XXXX"
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm font-mono text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rfq-email"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.email}
                      </label>
                      <input
                        id="rfq-email"
                        required
                        type="email"
                        dir="ltr"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.sa"
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="rfq-city"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.city}
                      </label>
                      <select
                        id="rfq-city"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      >
                        {SAUDI_CITIES.map((c) => (
                          <option key={c.id} value={c[locale]}>
                            {c[locale]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="rfq-track"
                        className="block text-xs font-semibold text-oak-ink mb-1.5"
                      >
                        {t.rfq.track}
                      </label>
                      <select
                        id="rfq-track"
                        value={customerTrack}
                        onChange={(e) =>
                          setCustomerTrack(e.target.value as CustomerTrack)
                        }
                        className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                      >
                        <option value="homeowner">{t.studio.tracks.homeowner}</option>
                        <option value="contractor">{t.studio.tracks.contractor}</option>
                        <option value="developer">{t.studio.tracks.developer}</option>
                        <option value="distributor">{t.studio.tracks.distributor}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="rfq-quantity"
                      className="block text-xs font-semibold text-oak-ink mb-1.5"
                    >
                      {t.rfq.quantity}
                    </label>
                    <input
                      id="rfq-quantity"
                      required
                      type="number"
                      min={1}
                      max={20000}
                      value={effectiveTotalDoors}
                      onChange={(e) =>
                        setEstimatedQuantity(
                          Math.max(1, Number(e.target.value) || 1)
                        )
                      }
                      className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm font-mono font-bold text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="rfq-notes"
                      className="block text-xs font-semibold text-oak-ink mb-1.5"
                    >
                      {t.rfq.notes}
                    </label>
                    <textarea
                      id="rfq-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder={
                        locale === "ar"
                          ? "اذكر تفاصيل المقاسات، سماكة الجدران، أو موعد التسليم المطلوب..."
                          : "Share dimensions, wall thickness, or target delivery window..."
                      }
                      className="w-full rounded-xl border border-stone-sand bg-stone-alabaster/50 px-3.5 py-2.5 text-sm text-oak-ink focus:border-bronze-500 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700"
                    >
                      {errorMessage}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="rfq-submit-button"
                    className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink px-6 py-4 text-sm font-bold text-stone-alabaster hover:bg-bronze-600 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>{t.rfq.submitting}</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>{t.rfq.submitBtn}</span>
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
