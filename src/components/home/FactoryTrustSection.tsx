"use client";

import React from "react";
import Image from "next/image";
import { Award, Building, MapPin, QrCode } from "lucide-react";
import { CERTIFICATIONS, KSA_PROJECTS } from "@/data/engineering";
import { UI_COPY } from "@/data/i18n";
import type { Locale } from "@/domain/wpc/types";

interface FactoryTrustSectionProps {
  locale: Locale;
}

export function FactoryTrustSection({ locale }: FactoryTrustSectionProps) {
  const t = UI_COPY[locale];

  return (
    <section
      id="factory"
      className="py-16 sm:py-24 bg-stone-warm border-b border-stone-sand/80"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 items-center">
          {/* Industrial Photography Showcase (6 cols) */}
          <div className="lg:col-span-6">
            <div className="relative aspect-[16/11] w-full overflow-hidden rounded-3xl border border-stone-sand shadow-xl bg-oak-ink">
              <Image
                src="/images/factory-line.jpg"
                alt={
                  locale === "ar"
                    ? "خطوط إنتاج أبواب WPC المؤتمتة في مصنع سنديان بالمملكة العربية السعودية"
                    : "Automated WPC door extrusion and CNC manufacturing line at SINDEAN Saudi factory"
                }
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-oak-ink/80 via-transparent to-transparent" />

              {/* MES QR Traceability Badge */}
              <div className="absolute bottom-4 inset-x-4 flex items-center justify-between gap-3 rounded-2xl border border-white/15 bg-oak-ink/85 p-3.5 text-white backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bronze-500/20 border border-bronze-400/40">
                    <QrCode className="h-5 w-5 text-bronze-400" />
                  </div>
                  <div>
                    <div className="text-xs font-bold">
                      {locale === "ar"
                        ? "تتبع رقمي لكل باب (SINDEAN MES)"
                        : "Per-Door Digital Traceability (SINDEAN MES)"}
                    </div>
                    <div className="text-[11px] text-stone-sand/80">
                      {locale === "ar"
                        ? "رقم تشغيلة البثق • فحص الأبعاد بالليزر • شهادة الضمان"
                        : "Extrusion batch ID • Laser QC log • 15-Year warranty link"}
                    </div>
                  </div>
                </div>
                <span className="hidden sm:inline-block font-mono text-[10px] font-bold text-emerald-bright">
                  LIVE QC
                </span>
              </div>
            </div>
          </div>

          {/* Copy + Certifications (6 cols) */}
          <div className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-bold tracking-wider uppercase text-emerald-industrial">
                {t.factory.eyebrow}
              </p>
              <h2 className="font-display text-3xl font-bold text-oak-ink sm:text-4xl">
                {t.factory.title}
              </h2>
              <p className="text-base leading-relaxed text-oak-muted">
                {t.factory.subtitle}
              </p>
            </div>

            {/* 4 Certification Badges */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CERTIFICATIONS.map((cert) => (
                <div
                  key={cert.code}
                  className="flex items-center gap-3 rounded-2xl border border-stone-sand bg-white p-4 shadow-2xs"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-warm text-bronze-700">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-mono text-xs font-bold text-oak-ink">
                      {cert.code}
                    </div>
                    <div className="text-xs text-oak-muted">
                      {cert.title[locale]}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Delivered KSA Projects Strip */}
        <div className="mt-14">
          <h3 className="font-display text-lg font-bold text-oak-ink mb-5">
            {t.factory.projectsTitle}
          </h3>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {KSA_PROJECTS.map((project) => (
              <div
                key={project.name.en}
                className="rounded-3xl border border-stone-sand bg-white p-5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-warm px-3 py-1 text-xs font-semibold text-oak-ink">
                    <MapPin className="h-3.5 w-3.5 text-bronze-600" />
                    {project.city[locale]}
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-industrial">
                    {project.doorCount} {t.factory.doorsSupplied}
                  </span>
                </div>
                <h4 className="mt-3.5 font-display text-base font-bold text-oak-ink">
                  {project.name[locale]}
                </h4>
                <div className="mt-2 flex items-center justify-between text-xs text-oak-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Building className="h-3.5 w-3.5" />
                    {project.sector[locale]}
                  </span>
                  <span className="font-medium text-bronze-700">
                    {project.series[locale]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
