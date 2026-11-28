import { NextResponse } from "next/server";
import type { CatalogStudioRoleKey } from "@/domain/catalog-studio/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getCatalogStudioWorkspace } from "@/lib/db/catalog-studio-service";

const VALID_ROLES = new Set<CatalogStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext<CatalogStudioRoleKey>(request, {
      requestedRole: searchParams.get("role"),
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const workspace = await getCatalogStudioWorkspace(auth.effectiveRole);
    return NextResponse.json(workspace, { status: 200 });
  } catch (err) {
    console.error("[GET /api/catalog-studio]", err);
    return NextResponse.json(
      { error: "تعذر تحميل بيانات استوديو الكتالوج والمنتجات." },
      { status: 500 }
    );
  }
}
