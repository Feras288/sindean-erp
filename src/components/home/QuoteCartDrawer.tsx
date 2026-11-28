"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  ClipboardList,
  Minus,
  Plus,
  Trash2,
  TrendingDown,
  X,
} from "lucide-react";
import { UI_COPY, formatNumber, formatSar } from "@/data/i18n";
import type { CartSummary, Locale } from "@/domain/wpc/types";

interface QuoteCartDrawerProps {
  open: boolean;
  locale: Locale;
  summary: CartSummary;
  onClose: () => void;
  onUpdateQty: (itemKey: string, nextQty: number) => void;
  onRemoveItem: (itemKey: string) => void;
  onClearAll: () => void;
  onProceedToRfq: () => void;
}

export function QuoteCartDrawer({
  open,
  locale,
  summary,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearAll,
  onProceedToRfq,
}: QuoteCartDrawerProps) {
  const t = UI_COPY[locale];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.cart.title}
      data-testid="quote-cart-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-stone-alabaster shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-sand bg-white px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-bronze-600" />
              <h3 className="font-display text-lg font-bold text-oak-ink">
                {t.cart.title}
              </h3>
            </div>
            <p className="mt-1 text-xs text-oak-muted">{t.cart.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={locale === "ar" ? "إغلاق" : "Close"}
            className="rounded-lg p-1.5 text-oak-muted hover:bg-stone-warm hover:text-oak-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {summary.items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12 space-y-3">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-stone-warm text-oak-muted">
                <ClipboardList className="h-7 w-7" />
              </div>
              <h4 className="font-display text-base font-bold text-oak-ink">
                {t.cart.emptyTitle}
              </h4>
              <p className="max-w-xs text-xs leading-relaxed text-oak-muted">
                {t.cart.emptyHint}
              </p>
            </div>
          ) : (
            <>
              {/* Combined Tier Banner */}
              <div className="rounded-2xl bg-oak-ink p-4 text-white space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-stone-sand/80">{t.cart.activeTier}</span>
                  <span className="rounded-full bg-emerald-industrial px-2.5 py-0.5 font-mono text-xs font-bold">
                    {summary.appliedTier.discountRate > 0
                      ? `-${Math.round(summary.appliedTier.discountRate * 100)}%`
                      : "B2C"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-display text-sm font-bold">
                    {summary.appliedTier.name[locale]}
                  </span>
                  <span className="font-mono text-xs text-bronze-400">
                    {formatNumber(summary.totalDoors)}{" "}
                    {locale === "ar" ? "باب" : "doors"}
                  </span>
                </div>

                {summary.nextTierUpsell && (
                  <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-[11px] text-emerald-100">
                    <TrendingDown className="h-4 w-4 shrink-0 text-emerald-bright" />
                    <span>
                      {locale === "ar"
                        ? `أضف ${summary.nextTierUpsell.doorsNeeded} باب من أي موديل لتفعيل خصم إضافي +${summary.nextTierUpsell.additionalDiscountPct}% على كامل القائمة!`
                        : `Add ${summary.nextTierUpsell.doorsNeeded} more doors of any model to unlock +${summary.nextTierUpsell.additionalDiscountPct}% off the entire quote!`}
                    </span>
                  </div>
                )}
              </div>

              {/* Cart Line Items */}
              <div className="space-y-3">
                {summary.items.map((item) => (
                  <div
                    key={item.itemKey}
                    className="flex gap-3 rounded-2xl border border-stone-sand bg-white p-3.5"
                  >
                    <div className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-stone-warm">
                      <Image
                        src={item.door.image}
                        alt={item.door.name[locale]}
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="truncate text-xs font-bold text-oak-ink">
                          {item.door.name[locale]}
                        </h4>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.itemKey)}
                          aria-label={t.cart.remove}
                          className="text-oak-muted hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[11px] text-oak-muted">
                        {item.finish.name[locale]} • {item.dimensionId} •{" "}
                        {item.includeInstallation
                          ? locale === "ar"
                            ? "شامل التركيب"
                            : "Incl. install"
                          : locale === "ar"
                            ? "توريد فقط"
                            : "Supply only"}
                      </p>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center rounded-lg border border-stone-sand bg-stone-alabaster">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(item.itemKey, item.quantity - 1)
                            }
                            aria-label="Decrease"
                            className="p-1.5 text-oak-ink hover:bg-stone-warm cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="px-2.5 font-mono text-xs font-bold text-oak-ink">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateQty(item.itemKey, item.quantity + 1)
                            }
                            aria-label="Increase"
                            className="p-1.5 text-oak-ink hover:bg-stone-warm cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        <div className="text-end">
                          <div className="font-mono text-xs font-bold text-oak-ink">
                            {formatSar(item.lineSubtotalSar, locale)}
                          </div>
                          <div className="font-mono text-[10px] text-oak-muted">
                            {formatSar(item.effectiveUnitSar, locale)} /{" "}
                            {locale === "ar" ? "باب" : "ea"}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer Totals */}
        {summary.items.length > 0 && (
          <div className="border-t border-stone-sand bg-white px-6 py-5 space-y-3">
            <dl className="space-y-1.5 text-xs">
              {summary.totalSavingsSar > 0 && (
                <div className="flex justify-between font-semibold text-emerald-industrial">
                  <dt>{t.studio.savingsBadge}</dt>
                  <dd className="font-mono">
                    {formatSar(summary.totalSavingsSar, locale)}
                  </dd>
                </div>
              )}
              <div className="flex justify-between text-oak-muted">
                <dt>{t.studio.subtotalBeforeVat}</dt>
                <dd className="font-mono font-semibold text-oak-ink">
                  {formatSar(summary.subtotalBeforeVatSar, locale)}
                </dd>
              </div>
              <div className="flex justify-between text-oak-muted">
                <dt>{t.studio.vatLabel}</dt>
                <dd className="font-mono font-semibold text-oak-ink">
                  {formatSar(summary.vatAmountSar, locale)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-stone-sand pt-2 text-sm font-bold text-oak-ink">
                <dt>{t.studio.grandTotalLabel}</dt>
                <dd
                  data-testid="cart-grand-total"
                  className="font-mono text-base text-bronze-700"
                >
                  {formatSar(summary.grandTotalSar, locale)}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={onProceedToRfq}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink px-5 py-3.5 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
            >
              <span>{t.cart.proceedRfq}</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onClearAll}
              className="w-full text-center text-[11px] font-medium text-oak-muted hover:text-red-600 cursor-pointer"
            >
              {t.cart.clearAll}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
