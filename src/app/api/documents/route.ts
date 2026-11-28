import { NextResponse } from "next/server";
import { DOCUMENT_ROLE_META } from "@/domain/documents/config";
import type { DocumentRoleKey } from "@/domain/documents/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getDocumentsWorkspace } from "@/lib/db/documents-service";

const VALID_ROLES = new Set<DocumentRoleKey>(
  Object.keys(DOCUMENT_ROLE_META) as DocumentRoleKey[]
);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderCode = searchParams.get("orderId") ?? searchParams.get("orderCode");
    const auth = await resolveApiAuthContext<DocumentRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getDocumentsWorkspace({
      orderCode,
      role: auth.effectiveRole,
    });
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/documents]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات مركز المستندات والطباعة من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
