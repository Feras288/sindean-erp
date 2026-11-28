import type { Metadata } from "next";
import React from "react";
import { ExecutiveDashboardClient } from "@/components/dashboard/ExecutiveDashboardClient";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getExecutiveDashboardSnapshot } from "@/lib/db/dashboard-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "لوحة تحكم مدير المصنع",
  description:
    "مركز القيادة التنفيذي والتشغيلي لمصنع سنديان لأبواب WPC — المؤشرات الرئيسية، القرارات العاجلة، مخطط تدفق الإنتاج للمحطات الخمس، وتنبيهات المخزون.",
};

export default async function DashboardPage() {
  const auth = await requirePageAuth({
    currentPath: "/dashboard",
    defaultRole: "factory_manager",
    internalOnly: true,
    allowedRoles: [
      "factory_manager",
      "production_manager",
      "coordinator",
      "sales_rep",
      "finance_officer",
      "warehouse_officer",
      "quality_inspector",
    ],
  });

  const session = auth.session;
  const snapshot = await getExecutiveDashboardSnapshot(session?.userId);

  return (
    <ExecutiveDashboardClient
      initialSnapshot={snapshot}
      viewerName={session?.fullName ?? "م. عبدالكريم السديري"}
      isDemoSession={session ? session.isDemoSession : true}
    />
  );
}
