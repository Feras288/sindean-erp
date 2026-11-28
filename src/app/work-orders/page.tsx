import type { Metadata } from "next";
import React from "react";
import { WorkOrdersClient } from "@/components/work-orders/WorkOrdersClient";
import { WO_ROLE_PERMISSIONS } from "@/domain/work-orders/constants";
import type { WorkOrderRoleKey } from "@/domain/work-orders/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getWorkOrdersSnapshot } from "@/lib/db/work-orders-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // Root layout applies `%s | سنديان SINDEAN` automatically
  title: "إدارة أوامر التشغيل والإطلاق للإنتاج",
  description:
    "نظام إدارة أوامر التشغيل والتخطيط وبوابة الإطلاق العشرية وجاهزية المواد وتتبع تنفيذ أبواب WPC في مصنع سنديان.",
};

const VALID_ROLES = new Set<WorkOrderRoleKey>(
  Object.keys(WO_ROLE_PERMISSIONS) as WorkOrderRoleKey[]
);

export default async function WorkOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{
    role?: string;
    demo?: string;
    createFor?: string;
    orderId?: string;
  }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth<WorkOrderRoleKey>({
    currentPath: "/work-orders",
    requestedRole: params.role,
    validRoles: VALID_ROLES,
    defaultRole: "production_manager",
    internalOnly: true,
  });
  const session = auth.session;
  const role = auth.effectiveRole;

  const snapshot = await getWorkOrdersSnapshot();

  return (
    <WorkOrdersClient
      initialSnapshot={snapshot}
      initialRole={role}
      initialDemoMode={resolveDemoFlag(params.demo)}
      initialCreateForOrderCode={params.createFor ?? null}
      initialOrderCode={params.orderId ?? null}
      viewerName={session?.fullName ?? WO_ROLE_PERMISSIONS[role].actorName}
    />
  );
}
