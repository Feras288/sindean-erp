import type { Metadata } from "next";
import { DeliveryWorkspaceClient } from "@/components/delivery/DeliveryWorkspaceClient";
import type { DeliveryRoleKey, DeliveryTabKey } from "@/domain/delivery/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getDeliveryWorkspace } from "@/lib/db/delivery-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إذن التسليم والشحن والتسليم الميداني | SINDEAN سنديان",
  description:
    "مركز إصدار أذون التسليم الموثقة وفق البوابة المزدوجة (الجاهزية + السداد الكامل)، مسح تحميل QR، جدولة الشحن، وتوقيع التسليم الميداني في مصنع سنديان لأبواب WPC.",
};

const VALID_ROLES = new Set<DeliveryRoleKey>([
  "delivery_coordinator",
  "factory_manager",
  "warehouse_officer",
  "driver",
  "finance_officer",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<DeliveryTabKey>([
  "eligibility",
  "dispatch",
  "handover",
  "history",
]);

interface DeliveryPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
    orderId?: string;
    permitCode?: string;
  }>;
}

export default async function DeliveryPage({ searchParams }: DeliveryPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<DeliveryRoleKey>({
    currentPath: "/delivery",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "delivery_coordinator",
    internalOnly: true,
  });
  const role = auth.effectiveRole;

  const initialWorkspace = await getDeliveryWorkspace(role, {
    driverId: auth.actor.driverId,
    actorName: auth.actor.fullName,
  });
  const defaultTab: DeliveryTabKey =
    role === "driver" ? "handover" : role === "warehouse_officer" ? "dispatch" : "eligibility";
  const rawTab = (sp.tab ?? defaultTab).toLowerCase() as DeliveryTabKey;
  const initialTab: DeliveryTabKey = VALID_TABS.has(rawTab) ? rawTab : defaultTab;

  return (
    <DeliveryWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialOrderId={sp.orderId ?? null}
      initialPermitCode={sp.permitCode ?? null}
    />
  );
}
