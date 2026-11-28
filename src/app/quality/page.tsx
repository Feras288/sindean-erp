import type { Metadata } from "next";
import { QualityWorkspaceClient } from "@/components/quality/QualityWorkspaceClient";
import type { QualityRoleKey } from "@/domain/quality/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getQualityWorkspace } from "@/lib/db/quality-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "فحص الجودة وإدارة إعادة العمل",
  description:
    "بوابة فحص الجودة النهائية لأبواب WPC، توثيق عدم المطابقة، تخطيط مسارات إعادة العمل، وتحليلات باريتو والمحطات في مصنع سنديان.",
};

const VALID_ROLES = new Set<QualityRoleKey>([
  "production_manager",
  "quality_inspector",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

interface QualityPageProps {
  searchParams: Promise<{
    doorId?: string;
    orderId?: string;
    tab?: string;
    role?: string;
  }>;
}

export default async function QualityPage({ searchParams }: QualityPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<QualityRoleKey>({
    currentPath: "/quality",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "production_manager",
    internalOnly: true,
  });
  const initialTab = sp.tab === "analytics" ? "analytics" : "inspect";

  const initialWorkspace = await getQualityWorkspace(auth.effectiveRole);

  return (
    <QualityWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialDoorId={sp.doorId ?? null}
      initialOrderId={sp.orderId ?? null}
      initialTab={initialTab}
    />
  );
}
