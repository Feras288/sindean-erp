import { NextResponse } from "next/server";
import { DOCUMENT_ROLE_META } from "@/domain/documents/config";
import type { DocumentRoleKey } from "@/domain/documents/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executeDocumentsAction,
  type DocumentActionInput,
} from "@/lib/db/documents-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const VALID_ROLES = new Set<DocumentRoleKey>(
  Object.keys(DOCUMENT_ROLE_META) as DocumentRoleKey[]
);

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<DocumentActionInput>;
    if (
      body.action !== "LOG_PRINT_OPEN" &&
      body.action !== "IMPORT_ORDER_JSON" &&
      body.action !== "RESET_DOCUMENTS_DEMO"
    ) {
      return NextResponse.json(
        { ok: false, messageAr: "نوع الإجراء غير صالح." },
        { status: 400 }
      );
    }

    const demoBlocked = guardDemoActionRequest(body.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext<DocumentRoleKey>(request, {
      requestedRole: "role" in body ? body.role : undefined,
      validRoles: VALID_ROLES,
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const scopedBody = auth.enforced
      ? ({ ...body, role: auth.effectiveRole } as DocumentActionInput)
      : (body as DocumentActionInput);

    const result = await executeDocumentsAction(scopedBody);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err) {
    console.error("[POST /api/documents/actions]", err);
    return NextResponse.json(
      { ok: false, messageAr: "حدث خطأ غير متوقع أثناء تنفيذ الإجراء." },
      { status: 500 }
    );
  }
}
