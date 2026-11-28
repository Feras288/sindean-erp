import type { Metadata } from "next";
import { ApprovalWorkspaceClient } from "@/components/approval/ApprovalWorkspaceClient";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getApprovalWorkspace } from "@/lib/db/approval-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";
import type { ApprovalRoleKey } from "@/domain/approval/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المراجعة والاعتماد",
  description:
    "مركز اتخاذ القرار الصناعي لمراجعة مواصفات أبواب WPC وفحص احتياجات المواد والمخزون واعتماد الطلبات وتوليد معرفات الأبواب وملصقات QR.",
};

const VALID_ROLES = new Set<ApprovalRoleKey>(["factory_manager", "coordinator"]);

export default async function ApprovalPage(props: {
  searchParams: Promise<{
    role?: string;
    orderId?: string;
    demo?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const auth = await requirePageAuth<ApprovalRoleKey>({
    currentPath: "/approval",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });
  const requestedRole: ApprovalRoleKey = auth.effectiveRole;
  const initialWorkspace = await getApprovalWorkspace(requestedRole);

  // Smart role auto-resolution applies ONLY in non-enforced dev/preview mode (never overrides a live session role!)
  let resolvedRole: ApprovalRoleKey = requestedRole;
  let resolvedOrderCode = sp.orderId ?? null;

  const isDemoMode = resolveDemoFlag(sp.demo);

  if (resolvedOrderCode) {
    const target = initialWorkspace.orders.find((o) => o.orderCode === resolvedOrderCode);
    if (target && !sp.role && !auth.enforced) {
      resolvedRole =
        target.status === "SUBMITTED" || target.status === "IN_REVIEW"
          ? "coordinator"
          : "factory_manager";
    }
  } else if (!isDemoMode) {
    // If the user opened /approval directly and has a newly submitted live order waiting, highlight it first
    const livePending = [...initialWorkspace.orders]
      .reverse()
      .find(
        (o) =>
          o.scenarioTag === "live_submitted_from_04" &&
          (o.status === "SUBMITTED" ||
            o.status === "IN_REVIEW" ||
            o.status === "AWAITING_APPROVAL")
      );
    if (livePending) {
      resolvedOrderCode = livePending.orderCode;
      if (!sp.role && !auth.enforced) {
        resolvedRole =
          livePending.status === "AWAITING_APPROVAL"
            ? "factory_manager"
            : "coordinator";
      }
    }
  }

  return (
    <ApprovalWorkspaceClient
      initialWorkspace={{ ...initialWorkspace, role: resolvedRole }}
      initialRole={resolvedRole}
      initialOrderCode={resolvedOrderCode ?? "ORD-2026-0051"}
      initialDemoMode={isDemoMode}
    />
  );
}
