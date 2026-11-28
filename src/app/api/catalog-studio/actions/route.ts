import { NextResponse } from "next/server";
import type { CatalogStudioRoleKey } from "@/domain/catalog-studio/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  CatalogStudioServiceError,
  executeCatalogStudioAction,
  type CatalogStudioActionPayload,
} from "@/lib/db/catalog-studio-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<CatalogStudioRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "distributor",
  "customer",
]);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as CatalogStudioActionPayload;
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { error: "طلب إجراء كتالوج غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<CatalogStudioRoleKey>(request, {
      requestedRole: body.role,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const result = await executeCatalogStudioAction({
      ...body,
      role: auth.effectiveRole,
    });
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof CatalogStudioServiceError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          meta: err.meta,
        },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/catalog-studio/actions]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء تنفيذ إجراء إدارة الكتالوج." },
      { status: 500 }
    );
  }
}
