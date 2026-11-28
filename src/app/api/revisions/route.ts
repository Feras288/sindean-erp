import { NextResponse } from "next/server";
import type { RevisionRoleKey } from "@/domain/revisions/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getRevisionsWorkspace } from "@/lib/db/revisions-service";

const VALID_ROLES = new Set<RevisionRoleKey>([
  "coordinator",
  "production_manager",
  "factory_manager",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const orderCode =
      searchParams.get("orderId") ?? searchParams.get("orderCode") ?? undefined;
    const auth = await resolveApiAuthContext<RevisionRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const data = await getRevisionsWorkspace({ orderCode, role: auth.effectiveRole });
    return NextResponse.json(data, { status: 200 });
  } catch (error) {
    console.error("GET /api/revisions error:", error);
    return NextResponse.json(
      { error: "تعذر تحميل مساحة المراجعات الهندسية من قاعدة البيانات." },
      { status: 500 }
    );
  }
}
