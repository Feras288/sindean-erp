import type { Metadata } from "next";
import { RevisionsWorkspaceClient } from "@/components/revisions/RevisionsWorkspaceClient";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getRevisionsWorkspace } from "@/lib/db/revisions-service";
import type { RevisionRoleKey } from "@/domain/revisions/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إدارة المراجعات والتعديلات الهندسية",
  description:
    "نظام إدارة التغييرات الهندسية (ECM) لمراجعة وتعديل مواصفات الأبواب بعد الاعتماد، والمقارنة البصرية قبل وبعد، وتحليل أثر السعر والمواد والإنتاج.",
};

const VALID_ROLES = new Set<RevisionRoleKey>([
  "coordinator",
  "production_manager",
  "factory_manager",
]);

export default async function RevisionsPage(props: {
  searchParams: Promise<{
    orderId?: string;
    revisionId?: string;
    from?: string;
    to?: string;
    role?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const auth = await requirePageAuth<RevisionRoleKey>({
    currentPath: "/revisions",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });
  const role = auth.effectiveRole;

  const initialWorkspace = await getRevisionsWorkspace({
    orderCode: sp.orderId ?? "ORD-2026-0042",
    role,
  });

  const initialComparePair =
    sp.from && sp.to ? { fromCode: sp.from, toCode: sp.to } : null;

  return (
    <RevisionsWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialRole={role}
      initialRevisionCode={sp.revisionId ?? null}
      initialComparePair={initialComparePair}
    />
  );
}
