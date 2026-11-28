"use client";

import React, { useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  Droplets,
  Flame,
  ShieldCheck,
  Volume2,
  X,
} from "lucide-react";
import { PRICING_TIERS } from "@/data/catalog";
import { formatSar } from "@/data/i18n";
import { getTierUnitPriceForDoor } from "@/domain/wpc/pricing-engine";
import type { DoorModel, Locale } from "@/domain/wpc/types";

interface DoorQuickViewModalProps {
  door: DoorModel | null;
  locale: Locale;
  onClose: () => void;
  onConfigureInStudio: (doorId: string, finishId: string) => void;
}

export function DoorQuickViewModal({
  door,
  locale,
  onClose,
  onConfigureInStudio,
}: DoorQuickViewModalProps) {
  useEffect(() => {
    if (!door) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [door, onClose]);

  if (!door) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-stone-sand bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={locale === "ar" ? "إغلاق النافذة" : "Close specifications"}
          className="absolute top-4 end-4 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-oak-ink/85 text-white hover:bg-bronze-600 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Image */}
          <div className="relative md:col-span-5 min-h-72 bg-stone-warm">
            <Image
              src={door.image}
              alt={door.name[locale]}
              fill
              sizes="(max-width: 768px) 100vw, 40vw"
              className="object-cover"
            />
            <div className="absolute bottom-3 start-3 rounded-xl bg-oak-ink/85 px-3 py-1 font-mono text-xs font-bold text-white">
              {door.sku}
            </div>
          </div>

          {/* Tech Specs & 4-Tier Price Table */}
          <div className="md:col-span-7 p-6 sm:p-8 space-y-5">
            <div>
              {door.badge && (
                <span className="inline-block rounded-full bg-bronze-500/15 px-3 py-1 text-xs font-bold text-bronze-700 mb-2">
                  {door.badge[locale]}
                </span>
              )}
              <h3
                id="quick-view-title"
                className="font-display text-2xl font-bold text-oak-ink"
              >
                {door.name[locale]}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-oak-muted">
                {door.description[locale]}
              </p>
            </div>

            {/* Technical Specs Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl bg-stone-alabaster p-3 text-center">
                <Droplets className="mx-auto h-4 w-4 text-emerald-industrial" />
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-sm font-bold text-oak-ink"
                >
                  &lt;{door.specs.waterAbsorptionPct}%
                </div>
                <div className="text-[10px] text-oak-muted">
                  {locale === "ar" ? "امتصاص الماء" : "Water Absorb."}
                </div>
              </div>
              <div className="rounded-2xl bg-stone-alabaster p-3 text-center">
                <Volume2 className="mx-auto h-4 w-4 text-bronze-600" />
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-sm font-bold text-oak-ink"
                >
                  {door.specs.acousticRatingDb} dB
                </div>
                <div className="text-[10px] text-oak-muted">
                  {locale === "ar" ? "عزل صوتي" : "Acoustic"}
                </div>
              </div>
              <div className="rounded-2xl bg-stone-alabaster p-3 text-center">
                <Flame className="mx-auto h-4 w-4 text-bronze-600" />
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-sm font-bold text-oak-ink"
                >
                  {door.specs.fireClass}
                </div>
                <div className="text-[10px] text-oak-muted">
                  {locale === "ar" ? "مثبط للهب" : "Fire Class"}
                </div>
              </div>
              <div className="rounded-2xl bg-stone-alabaster p-3 text-center">
                <ShieldCheck className="mx-auto h-4 w-4 text-emerald-industrial" />
                <div
                  dir="ltr"
                  className="mt-1 font-mono text-sm font-bold text-oak-ink"
                >
                  {door.specs.densityKgM3}
                </div>
                <div className="text-[10px] text-oak-muted">
                  {locale === "ar" ? "كجم/م³ — كثافة" : "kg/m³ Density"}
                </div>
              </div>
            </div>

            {/* 4-Tier Price Table */}
            <div>
              <h4 className="text-xs font-bold text-oak-ink mb-2.5">
                {locale === "ar"
                  ? "جدول الأسعار المتدرجة المباشر من المصنع (قبل الضريبة):"
                  : "Direct Factory Tiered Price Schedule (Excl. VAT):"}
              </h4>
              <div className="overflow-hidden rounded-2xl border border-stone-sand">
                <table className="w-full text-xs">
                  <thead className="bg-stone-warm text-oak-muted">
                    <tr>
                      <th className="px-3.5 py-2.5 text-start font-semibold">
                        {locale === "ar" ? "الشريحة" : "Tier"}
                      </th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">
                        {locale === "ar" ? "الكمية" : "Volume"}
                      </th>
                      <th className="px-3.5 py-2.5 text-start font-semibold">
                        {locale === "ar" ? "الخصم" : "Discount"}
                      </th>
                      <th className="px-3.5 py-2.5 text-end font-semibold">
                        {locale === "ar" ? "سعر الباب" : "Unit Price"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-sand/60">
                    {PRICING_TIERS.map((tier) => {
                      const unit = getTierUnitPriceForDoor(
                        door.baseRetailPriceSar,
                        tier
                      );
                      return (
                        <tr key={tier.id}>
                          <td className="px-3.5 py-2.5 font-medium text-oak-ink">
                            {tier.name[locale]}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-oak-muted">
                            {tier.shortLabel[locale]}
                          </td>
                          <td className="px-3.5 py-2.5 font-mono font-bold text-emerald-industrial">
                            {tier.discountRate > 0
                              ? `-${Math.round(tier.discountRate * 100)}%`
                              : "—"}
                          </td>
                          <td className="px-3.5 py-2.5 text-end font-mono font-bold text-oak-ink">
                            {formatSar(unit, locale)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="inline-flex items-center gap-1.5 text-xs text-oak-muted">
                <CheckCircle2 className="h-4 w-4 text-emerald-industrial" />
                <span>{door.idealFor[locale]}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/products/${door.slug}`}
                  onClick={onClose}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-stone-sand bg-stone-alabaster px-4 py-2.5 text-xs font-bold text-oak-ink hover:border-bronze-500 transition-colors"
                >
                  <span>
                    {locale === "ar"
                      ? "صفحة المنتج والمُخصّص الكامل"
                      : "Full Product & Configurator"}
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onConfigureInStudio(door.id, door.defaultFinishId);
                  }}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-oak-ink px-4 py-2.5 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
                >
                  <Calculator className="h-4 w-4" />
                  <span>
                    {locale === "ar" ? "تسعير في الحاسبة" : "Price in Studio"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
