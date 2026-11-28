"use client";

import React from "react";
import Link from "next/link";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import { CERTIFICATIONS } from "@/data/engineering";
import { UI_COPY } from "@/data/i18n";
import type { Locale } from "@/domain/wpc/types";

interface SiteFooterProps {
  locale: Locale;
}

export function SiteFooter({ locale }: SiteFooterProps) {
  const t = UI_COPY[locale];

  return (
    <footer className="bg-oak-ink text-stone-sand border-t border-white/10">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-12">
          {/* Brand Column */}
          <div className="lg:col-span-4 space-y-4">
            <Link href="/" className="inline-block">
              <SindeanLogo variant="light" />
            </Link>
            <p className="text-xs leading-relaxed text-stone-sand/75 max-w-sm">
              {t.footer.tagline}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {CERTIFICATIONS.map((c) => (
                <span
                  key={c.code}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 font-mono text-[10px] font-semibold text-bronze-400"
                >
                  {c.code}
                </span>
              ))}
            </div>
          </div>

          {/* Platform Sections */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              {t.footer.colPlatform}
            </h3>
            <ul className="space-y-2 text-xs text-stone-sand/80">
              <li>
                <Link
                  href="/catalog"
                  className="hover:text-bronze-400 transition-colors font-semibold text-white"
                >
                  {locale === "ar"
                    ? "الكتالوج المتقدم ومقارنة الأبواب"
                    : "Advanced Catalog & Comparison"}
                </Link>
              </li>
              <li>
                <Link
                  href="/#pricing-studio"
                  className="hover:text-bronze-400 transition-colors"
                >
                  {t.nav.pricing}
                </Link>
              </li>
              <li>
                <Link
                  href="/#wpc-engineering"
                  className="hover:text-bronze-400 transition-colors"
                >
                  {t.nav.engineering}
                </Link>
              </li>
              <li>
                <Link
                  href="/#segments"
                  className="hover:text-bronze-400 transition-colors"
                >
                  {t.nav.segments}
                </Link>
              </li>
              <li>
                <Link
                  href="/track"
                  className="hover:text-bronze-400 transition-colors font-semibold text-white"
                >
                  {locale === "ar"
                    ? "تتبع التصنيع الحي (MES QR)"
                    : "Live MES QR Tracking"}
                </Link>
              </li>
              <li>
                <Link
                  href="/production-board"
                  className="hover:text-bronze-400 transition-colors"
                >
                  {locale === "ar"
                    ? "لوحة قيادة الإنتاج (MES)"
                    : "Factory Floor Console (MES)"}
                </Link>
              </li>
              <li>
                <Link
                  href="/#rfq-section"
                  className="hover:text-bronze-400 transition-colors"
                >
                  {t.requestQuote}
                </Link>
              </li>
            </ul>
          </div>

          {/* KSA Locations */}
          <div className="lg:col-span-3 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              {t.footer.colBranches}
            </h3>
            <ul className="space-y-2 text-xs text-stone-sand/80 leading-relaxed">
              {t.footer.branches.map((branch) => (
                <li key={branch}>{branch}</li>
              ))}
            </ul>
          </div>

          {/* Compliance & Direct Contact */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="font-display text-sm font-bold text-white">
              {t.footer.colCompliance}
            </h3>
            <div className="space-y-2 text-xs text-stone-sand/80 font-mono">
              <p>VAT: 15% ZATCA</p>
              <p>Warranty: 15 Years</p>
              <p>ISO 9001:2015</p>
              <p className="text-bronze-400">sales@sindean.sa</p>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-6 text-xs text-stone-sand/65 sm:flex-row sm:items-center sm:justify-between">
          <p>{t.footer.rights}</p>
          <p className="font-mono text-[11px]">
            SINDEAN ERP / MES Commerce Engine v1.1
          </p>
        </div>
      </div>
    </footer>
  );
}
