import { NextResponse } from "next/server";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { resolveCommercialDataScope } from "@/lib/auth/data-scope";
import {
  OrderReviewDomainError,
  submitOrderForReview,
  type SubmitOrderReviewInput,
} from "@/lib/db/order-review-service";
import {
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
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
      defaultRole: "distributor",
    });
    if (!auth.ok) return auth.response;

    const body = (await request.json()) as Partial<SubmitOrderReviewInput>;
    if (!body.draft || !body.declarations || !body.idempotencyKey) {
      return NextResponse.json(
        { error: "بيانات إرسال الطلب غير مكتملة." },
        { status: 400 }
      );
    }

    const allowSimulateFailure =
      !isDemoToolsDisabled() && !isProductionAuthEnforced();

    const result = await submitOrderForReview({
      draft: body.draft,
      declarations: body.declarations,
      idempotencyKey: body.idempotencyKey,
      actorName:
        auth.enforced && auth.actor.fullName
          ? auth.actor.fullName
          : body.actorName,
      simulateFailure: allowSimulateFailure && Boolean(body.simulateFailure),
      scope: resolveCommercialDataScope(auth.actor),
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof OrderReviewDomainError) {
      return NextResponse.json(
        { error: err.message, details: err.details ?? [] },
        { status: err.statusCode }
      );
    }
    console.error("[POST /api/order-review/submit]", err);
    return NextResponse.json(
      { error: "حدث خطأ غير متوقع أثناء إرسال الطلب للمراجعة." },
      { status: 500 }
    );
  }
}
