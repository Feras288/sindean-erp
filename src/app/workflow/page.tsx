import type { Metadata } from "next";
import { WorkflowWorkspaceClient } from "@/components/workflow/WorkflowWorkspaceClient";
import { WORKFLOW_ROLE_PERMISSIONS } from "@/domain/workflow/config";
import type { WorkflowRoleKey, WorkflowTabKey } from "@/domain/workflow/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getWorkflowWorkspace } from "@/lib/db/workflow-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إدارة ومراقبة سير العمل",
  description:
    "مركز إدارة ومراقبة سير العمل والتنسيق بين الأقسام والمهام والموانع في مصنع سنديان لأبواب WPC — الرياض.",
};

const VALID_TABS = new Set<WorkflowTabKey>([
  "overview",
  "map",
  "tasks",
  "blockers",
  "history",
]);

interface WorkflowPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
    orderId?: string;
    demo?: string;
  }>;
}

const VALID_ROLES = new Set<WorkflowRoleKey>(
  Object.keys(WORKFLOW_ROLE_PERMISSIONS) as WorkflowRoleKey[]
);

export default async function WorkflowPage({ searchParams }: WorkflowPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<WorkflowRoleKey>({
    currentPath: "/workflow",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "overview").toLowerCase() as WorkflowTabKey;
  const initialTab: WorkflowTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : sp.orderId
    ? "map"
    : "overview";

  // P1: deep-linked orders stay visible even after leaving the live retention window.
  const initialWorkspace = await getWorkflowWorkspace(auth.effectiveRole, {
    focusOrderCode: sp.orderId ?? null,
  });

  return (
    <WorkflowWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialOrderCode={sp.orderId ?? "ORD-2026-0042"}
      initialDemoMode={resolveDemoFlag(sp.demo)}
    />
  );
}
