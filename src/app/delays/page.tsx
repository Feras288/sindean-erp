import type { Metadata } from "next";
import { DelaysWorkspaceClient } from "@/components/delays/DelaysWorkspaceClient";
import type { DelaysRoleKey, DelayTabKey } from "@/domain/delays/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getDelaysWorkspace } from "@/lib/db/delays-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المتأخرات والراكد | SINDEAN سنديان",
  description:
    "مركز متابعة استثناءات التشغيل وتجاوز أزمنة المحطات وركود عدم المسح والخريطة الحرارية في مصنع سنديان لأبواب WPC.",
};

const VALID_ROLES = new Set<DelaysRoleKey>([
  "production_manager",
  "factory_manager",
  "station_worker",
  "distributor",
  "customer",
]);

interface DelaysPageProps {
  searchParams: Promise<{
    tab?: string;
    doorId?: string;
    orderId?: string;
    role?: string;
  }>;
}

export default async function DelaysPage({ searchParams }: DelaysPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<DelaysRoleKey>({
    currentPath: "/delays",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "production_manager",
    internalOnly: true,
  });
  const initialTab: DelayTabKey = sp.tab === "stale" ? "stale" : "overrun";

  const initialWorkspace = await getDelaysWorkspace(auth.effectiveRole);

  return (
    <DelaysWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialDoorId={sp.doorId ?? null}
      initialOrderId={sp.orderId ?? null}
    />
  );
}
