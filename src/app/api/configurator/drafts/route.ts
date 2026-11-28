import { NextRequest, NextResponse } from "next/server";
import type { CpqDraft } from "@/domain/cpq/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { resolveCommercialDataScope } from "@/lib/auth/data-scope";
import {
  getConfiguratorBootstrap,
  upsertConfiguratorDraft,
} from "@/lib/db/configurator-service";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveApiAuthContext(request, {
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "distributor",
        "customer",
      ],
      defaultRole: "coordinator",
    });
    if (!auth.ok) return auth.response;

    const draftCode = request.nextUrl.searchParams.get("draft") ?? undefined;
    const data = await getConfiguratorBootstrap(
      draftCode,
      resolveCommercialDataScope(auth.actor)
    );
    return NextResponse.json(
      { activeDraft: data.activeDraft, recentDrafts: data.recentDrafts },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/configurator/drafts failed:", error);
    return NextResponse.json(
      { error: "تعذر استرجاع المسودات المحفوظة." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveApiAuthContext(request, {
      allowedRoles: [
        "factory_manager",
        "production_manager",
        "coordinator",
        "sales_rep",
        "distributor",
        "customer",
      ],
      defaultRole: "coordinator",
    });
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as {
      draft?: CpqDraft;
      status?: "DRAFT" | "READY_FOR_REVIEW";
    };

    if (!body.draft || typeof body.draft !== "object" || !Array.isArray(body.draft.lines)) {
      return NextResponse.json(
        { error: "بنية المسودة المرسلة غير مكتملة." },
        { status: 400 }
      );
    }

    const status = body.status === "READY_FOR_REVIEW" ? "READY_FOR_REVIEW" : "DRAFT";
    const result = await upsertConfiguratorDraft(
      body.draft,
      status,
      resolveCommercialDataScope(auth.actor)
    );

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("POST /api/configurator/drafts failed:", error);
    return NextResponse.json(
      { error: "تعذر حفظ المسودة في قاعدة البيانات." },
      { status: 500 }
    );
  }
}
