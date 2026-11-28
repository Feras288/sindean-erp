import type { Metadata } from "next";
import React from "react";
import { OrdersWorkspaceClient } from "@/components/orders/OrdersWorkspaceClient";
import type { OrdersRoleKey } from "@/domain/orders/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getOrdersWorkspaceSnapshot } from "@/lib/db/orders-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Root layout applies `%s | سنديان SINDEAN` automatically
  title: "قائمة الطلبات وإدارة متابعتها",
  description:
    "مساحة عمل إدارة الطلبات المتقدمة لمصنع سنديان — الجدول التشغيلي، لوحة الكانبان للعرض فقط، التقويم حسب مواعيد التسليم، العروض المحفوظة، وعزل نطاق مندوب المبيعات.",
};

const VALID_ROLES = new Set<OrdersRoleKey>([
  "factory_manager",
  "coordinator",
  "sales_rep",
]);

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    repId?: string;
    demo?: string;
    orderId?: string;
  }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth<OrdersRoleKey>({
    currentPath: "/orders",
    requestedRole: params.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const snapshot = await getOrdersWorkspaceSnapshot({
    role: auth.effectiveRole,
    repId: auth.enforced ? auth.actor.salesRepId : (params.repId ?? auth.actor.salesRepId),
    requestedOrderCode: params.orderId,
  });

  return (
    <OrdersWorkspaceClient
      initialSnapshot={snapshot}
      initialDemoMode={resolveDemoFlag(params.demo)}
      initialPreviewOrderCode={
        snapshot.outOfScopeRequestedOrder ? null : params.orderId ?? null
      }
    />
  );
}
