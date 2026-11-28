import type { Metadata } from "next";
import { DocumentsWorkspaceClient } from "@/components/documents/DocumentsWorkspaceClient";
import { DOCUMENT_ROLE_META } from "@/domain/documents/config";
import type { DocumentRoleKey, DocumentTabKey } from "@/domain/documents/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getDocumentsWorkspace } from "@/lib/db/documents-service";

export const metadata: Metadata = {
  title: "المستندات والطباعة",
  description:
    "مركز المستندات التشغيلية والطباعة وملصقات QR لمنصة سنديان لأبواب WPC — أمر التشغيل، ملصقات QR، أمر صرف المواد، وكشف الحساب.",
};

export const dynamic = "force-dynamic";

interface DocumentsPageProps {
  searchParams: Promise<{
    orderId?: string;
    orderCode?: string;
    doc?: string;
    document?: string;
    spec?: string;
    role?: string;
  }>;
}

function normalizeTab(raw?: string): DocumentTabKey | undefined {
  const normalized = raw?.replace(/-/g, "_");
  if (
    normalized === "work_order" ||
    normalized === "qr_labels" ||
    normalized === "material_issue" ||
    normalized === "account_statement"
  ) {
    return normalized;
  }
  return undefined;
}

const VALID_ROLES = new Set<DocumentRoleKey>(
  Object.keys(DOCUMENT_ROLE_META) as DocumentRoleKey[]
);

export default async function DocumentsPage({ searchParams }: DocumentsPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<DocumentRoleKey>({
    currentPath: "/documents",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const workspace = await getDocumentsWorkspace({
    orderCode: sp.orderId ?? sp.orderCode ?? "ORD-2026-0042",
    role: auth.effectiveRole,
  });

  return (
    <DocumentsWorkspaceClient
      initialWorkspace={workspace}
      initialTab={normalizeTab(sp.doc ?? sp.document)}
      initialSpec={sp.spec ?? null}
    />
  );
}
