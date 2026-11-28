import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import {
  executePublicTrackingAction,
  PublicTrackingServiceError,
  type PublicTrackingActionPayload,
} from "@/lib/db/public-tracking-service";
import { guardDemoActionRequest } from "@/lib/runtime/demo-guard";

const ActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("ISSUE_SECURE_LINK"),
    role: z.string().min(1),
    orderCode: z.string().min(3).max(40),
    ttlDays: z.number().int().min(1).max(365).optional(),
    actorName: z.string().max(120).optional(),
  }),
  z.object({
    action: z.literal("REVOKE_TRACKING_LINK"),
    role: z.string().min(1),
    trackingLinkId: z.string().min(3).max(80),
    reasonAr: z.string().max(300).optional(),
    actorName: z.string().max(120).optional(),
  }),
  z.object({
    action: z.literal("RENEW_TRACKING_LINK"),
    role: z.string().min(1),
    trackingLinkId: z.string().min(3).max(80),
    ttlDays: z.number().int().min(1).max(365).optional(),
    actorName: z.string().max(120).optional(),
  }),
  z.object({
    action: z.literal("DEMO_ADVANCE_DOOR_READY"),
    demoToken: z.string().min(3).max(120),
  }),
  z.object({
    action: z.literal("DEMO_COMPLETE_ALL_READY"),
    demoToken: z.string().min(3).max(120),
  }),
  z.object({
    action: z.literal("DEMO_RECORD_DELIVERY"),
    demoToken: z.string().min(3).max(120),
  }),
  z.object({
    action: z.literal("DEMO_TOGGLE_WHATSAPP_CONFIG"),
    configured: z.boolean(),
    phoneNumber: z.string().max(30).optional(),
  }),
  z.object({
    action: z.literal("DEMO_RESET"),
  }),
]);

const HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  "Referrer-Policy": "no-referrer",
};

export async function POST(request: Request) {
  try {
    const raw = await request.json();
    const parsed = ActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_PAYLOAD",
          error: "بيانات الإجراء غير مكتملة أو غير صالحة.",
        },
        { status: 400, headers: HEADERS }
      );
    }

    const demoBlocked = guardDemoActionRequest(parsed.data.action);
    if (demoBlocked) return demoBlocked;

    const auth = await resolveApiAuthContext(request, {
      requestedRole: "role" in parsed.data ? parsed.data.role : undefined,
      allowedRoles: ["factory_manager", "production_manager", "coordinator", "sales_rep"],
      defaultRole: "factory_manager",
      internalOnly: true,
    });
    if (!auth.ok) return auth.response;

    const actionData =
      auth.enforced && "role" in parsed.data
        ? {
            ...parsed.data,
            role: auth.effectiveRole,
            actorName: auth.actor.fullName ?? parsed.data.actorName,
          }
        : parsed.data;

    const result = await executePublicTrackingAction(
      actionData as PublicTrackingActionPayload
    );
    return NextResponse.json(result, { status: 200, headers: HEADERS });
  } catch (err) {
    if (err instanceof PublicTrackingServiceError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode, headers: HEADERS }
      );
    }
    console.error("[POST /api/public-tracking/actions] Action failed");
    return NextResponse.json(
      { ok: false, error: "تعذر تنفيذ الإجراء المطلوب حالياً." },
      { status: 500, headers: HEADERS }
    );
  }
}
