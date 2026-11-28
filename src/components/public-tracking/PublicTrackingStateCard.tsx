"use client";

import React from "react";
import {
  Check,
  Clock,
  Copy,
  Link2Off,
  Lock,
  MessageCircle,
  ShieldAlert,
} from "lucide-react";
import type {
  PublicTrackingAccessState,
  PublicTrackingFactoryBannerDto,
} from "@/domain/public-tracking/types";

interface PublicTrackingStateCardProps {
  state: Exclude<PublicTrackingAccessState, "VALID">;
  titleAr: string;
  messageAr: string;
  factory: PublicTrackingFactoryBannerDto;
  copied: boolean;
  onCopyRequestMessage: () => void;
}

/**
 * Calm, zero-data-leak Error & Missing Token States (Sections 24, 25, 26, 39):
 * - NEVER displays order number, customer name, or technical raw errors.
 * - NEVER offers an order-number search form.
 * - Offers WhatsApp contact when factory number is configured, or safe copyable request text when unconfigured.
 */
export function PublicTrackingStateCard({
  state,
  titleAr,
  messageAr,
  factory,
  copied,
  onCopyRequestMessage,
}: PublicTrackingStateCardProps) {
  const isExpired = state === "EXPIRED_TOKEN";
  const isMissing = state === "MISSING_TOKEN";
  const isRateLimited = state === "RATE_LIMITED";

  return (
    <section
      role="status"
      aria-live="polite"
      data-testid={`public-tracking-state-${state.toLowerCase()}`}
      className="sindean-fade-in rounded-3xl border border-stone-sand bg-white p-6 text-center shadow-xs sm:p-10"
    >
      {/* Calm Emblem */}
      <div
        className={`mx-auto flex h-16 w-16 items-center justify-center rounded-3xl border ${
          isExpired
            ? "border-amber-200 bg-amber-50 text-amber-700"
            : isMissing
              ? "border-bronze-400/40 bg-bronze-400/10 text-bronze-700"
              : isRateLimited
                ? "border-rose-200 bg-rose-50 text-rose-700"
                : "border-stone-sand bg-stone-warm text-oak-muted"
        }`}
      >
        {isExpired ? (
          <Clock className="h-8 w-8" aria-hidden="true" />
        ) : isMissing ? (
          <Lock className="h-8 w-8" aria-hidden="true" />
        ) : isRateLimited ? (
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        ) : (
          <Link2Off className="h-8 w-8" aria-hidden="true" />
        )}
      </div>

      <h1
        data-testid="state-card-title"
        className="mt-5 font-display text-xl font-bold text-oak-ink sm:text-2xl"
      >
        {titleAr}
      </h1>

      <p
        data-testid="state-card-message"
        className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-oak-muted sm:text-base"
      >
        {messageAr}
      </p>

      {/* Contact / New Link Request Action */}
      <div className="mx-auto mt-6 max-w-md space-y-3">
        {factory.factoryWhatsAppAvailable && factory.supportWhatsAppUrl ? (
          <a
            href={factory.supportWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="state-whatsapp-contact-link"
            className="inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-industrial px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>تواصل مع المصنع عبر واتساب</span>
          </a>
        ) : (
          <div className="space-y-3 rounded-2xl border border-stone-sand bg-stone-alabaster p-4 text-start">
            <p
              data-testid="state-whatsapp-unavailable-notice"
              className="text-xs font-semibold text-oak-muted"
            >
              {factory.unavailableWhatsAppNoticeAr}
            </p>
            <div className="rounded-xl border border-stone-sand bg-white p-3 text-xs leading-relaxed text-oak-ink">
              {factory.newLinkRequestMessageAr}
            </div>
            <button
              type="button"
              onClick={onCopyRequestMessage}
              data-testid="state-copy-new-link-btn"
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-stone-sand bg-white px-4 py-2.5 text-xs font-bold text-oak-ink transition hover:border-bronze-500 hover:bg-stone-warm/60"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-industrial" aria-hidden="true" />
                  <span>تم نسخ نص طلب الرابط</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-bronze-600" aria-hidden="true" />
                  <span>نسخ رسالة طلب رابط تتبع جديد</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
