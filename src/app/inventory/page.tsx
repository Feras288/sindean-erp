import type { Metadata } from "next";
import { InventoryWorkspaceClient } from "@/components/inventory/InventoryWorkspaceClient";
import type { InventoryRoleKey, InventoryTabKey } from "@/domain/inventory/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getInventoryWorkspace } from "@/lib/db/inventory-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إدارة المخزون والمواد | SINDEAN سنديان",
  description:
    "مركز إدارة المخزون والمواد وأفلام التشطيب والحجوزات وسجل الحركات الإضافي فقط وأوامر الصرف في مصنع سنديان لأبواب WPC.",
};

const VALID_ROLES = new Set<InventoryRoleKey>([
  "factory_manager",
  "warehouse_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<InventoryTabKey>([
  "materials",
  "films",
  "ledger",
  "issues",
]);

interface InventoryPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
    materialId?: string;
    orderId?: string;
    issueOrderId?: string;
  }>;
}

export default async function InventoryPage({
  searchParams,
}: InventoryPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<InventoryRoleKey>({
    currentPath: "/inventory",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "warehouse_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "materials").toLowerCase() as InventoryTabKey;
  const initialTab: InventoryTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "materials";

  const initialWorkspace = await getInventoryWorkspace(auth.effectiveRole);

  return (
    <InventoryWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialMaterialId={sp.materialId ?? null}
      initialOrderId={sp.orderId ?? null}
      initialIssueOrderId={sp.issueOrderId ?? null}
    />
  );
}
