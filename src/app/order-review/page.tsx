import type { Metadata } from "next";
import React from "react";
import { OrderReviewClient } from "@/components/order-review/OrderReviewClient";
import type { CpqRoleContext } from "@/domain/cpq/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { resolveCommercialDataScope } from "@/lib/auth/data-scope";
import { getOrderReviewBootstrap } from "@/lib/db/order-review-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Root layout applies `%s | سنديان SINDEAN` automatically
  title: "مراجعة الطلب وإرساله",
  description:
    "المرحلة النهائية لمراجعة بنود أبواب WPC والمواصفات والأسعار التقديرية والدفعة المقدمة والمرفقات وإقرارات التحقق قبل إرسال الطلب لمصنع سنديان.",
};

function mapToCpqRoleContext(role: string): CpqRoleContext {
  if (role === "sales_rep") return "sales_rep";
  if (role === "distributor" || role === "customer") return "distributor";
  return "coordinator";
}

export default async function OrderReviewPage({
  searchParams,
}: {
  searchParams: Promise<{
    draft?: string;
    orderId?: string;
    role?: string;
    demo?: string;
    scenario?: string;
  }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth({
    currentPath: "/order-review",
    requestedRole: params.role,
    allowedRoles: [
      "factory_manager",
      "production_manager",
      "coordinator",
      "sales_rep",
      "distributor",
      "customer",
    ],
    defaultRole: "distributor",
  });

  const role = mapToCpqRoleContext(auth.effectiveRole);
  // P0-1: SSR/RSC props are scoped to the caller's commercial account BEFORE serialization.
  const bootstrap = await getOrderReviewBootstrap({
    draftCode: params.draft,
    orderId: params.orderId,
    role,
    scope: resolveCommercialDataScope(auth.actor),
  });

  return (
    <OrderReviewClient
      bootstrap={bootstrap}
      initialRole={role}
      initialDemoMode={resolveDemoFlag(params.demo)}
      initialScenario={params.scenario}
      initialOrderId={params.orderId ?? null}
    />
  );
}
