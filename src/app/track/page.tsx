import type { Metadata } from "next";
import React from "react";
import { PublicTrackingClient } from "@/components/public-tracking/PublicTrackingClient";
import { resolvePublicTrackingByToken } from "@/lib/db/public-tracking-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تتبع طلبك | سنديان",
  description:
    "تابع مراحل طلب أبواب WPC الخاصة بك في مصنع سنديان من الاستلام والاعتماد حتى التصنيع والجاهزية والتسليم عبر رابط تتبع آمن.",
  referrer: "no-referrer",
  robots: {
    index: false,
    follow: false,
  },
};

/**
 * SINDEAN Screen 21 — Public Order Tracking (/track?t=<secure-token>)
 *
 * Strictly token-gated SSR page:
 * - Reads ONLY `t` (tracking token) and optional `demo=1` (QA preview tools).
 * - Explicitly IGNORES `orderId` and `code` so URL tampering cannot bypass token auth.
 * - Never returns financial data, customer PII, or internal factory details.
 */
export default async function TrackPage({
  searchParams,
}: {
  searchParams: Promise<{ t?: string; demo?: string }>;
}) {
  const params = await searchParams;
  const rawToken = params.t?.trim() ?? "";
  const isDemoMode = resolveDemoFlag(params.demo);

  const initialResponse = await resolvePublicTrackingByToken({
    rawToken,
    clientKey: "internal-ssr",
    includeDemoCatalog: isDemoMode,
  });

  return (
    <PublicTrackingClient
      initialResponse={initialResponse}
      initialToken={rawToken}
      isDemoMode={isDemoMode}
    />
  );
}
