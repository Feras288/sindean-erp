import { NextResponse } from "next/server";
import { buildSafePortalExportPayload } from "@/domain/portal/engine";
import type { PortalExportPayload } from "@/domain/portal/types";
import { resolveApiAuthContext } from "@/lib/auth/api-guard";
import { getPortalWorkspace, PortalServiceError } from "@/lib/db/portal-service";

const VALID_SCOPES = new Set<PortalExportPayload["exportScope"]>([
  "FULL_ACCOUNT",
  "PAYMENTS",
  "SUPPORT_TICKETS",
  "DRAFTS",
]);

/**
 * GET /api/portal/export
 * Generates a strictly scoped, zero-secret, zero-internal-stock JSON export for the active account.
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const auth = await resolveApiAuthContext(request, {
      requestedRole: searchParams.get("role"),
      allowedRoles: ["distributor", "customer"],
      defaultRole: "distributor",
    });
    if (!auth.ok) return auth.response;

    const strictScope =
      auth.enforced ||
      Boolean(auth.actor.session && !auth.actor.session.isDemoSession);
    const role = strictScope ? auth.effectiveRole : searchParams.get("role");
    const userId = strictScope
      ? (auth.actor.iamUserId ?? auth.actor.userId)
      : searchParams.get("userId");
    const rawScope = (
      searchParams.get("scope") ?? "FULL_ACCOUNT"
    ).toUpperCase() as PortalExportPayload["exportScope"];
    const scope = VALID_SCOPES.has(rawScope) ? rawScope : "FULL_ACCOUNT";

    const ws = await getPortalWorkspace({
      role,
      userId,
      enforced: strictScope,
      sessionActor: auth.actor.session
        ? {
            userId: auth.actor.userId,
            iamUserId: auth.actor.iamUserId,
            fullName: auth.actor.fullName,
            email: auth.actor.session.email,
            role: auth.actor.session.role,
            linkedDistributorId: auth.actor.linkedDistributorId,
            linkedCustomerId: auth.actor.linkedCustomerId,
          }
        : null,
    });
    const payload = buildSafePortalExportPayload({
      scope,
      exportedAt: ws.generatedAt,
      portalUser: {
        userId: ws.portalUser.userId,
        displayName: ws.portalUser.displayName,
        roleId: ws.portalUser.roleId,
      },
      linkedAccount: {
        accountId: ws.linkedAccount.accountId,
        accountType: ws.linkedAccount.accountType,
        displayName: ws.linkedAccount.displayName,
        city: ws.linkedAccount.city,
      },
      orders: ws.orders,
      drafts: ws.drafts,
      savedTemplates: ws.savedTemplates.map((t) => ({
        templateId: t.templateId,
        title: t.title,
        descriptionAr: t.descriptionAr,
        configurationSnapshot: t.configurationSnapshot,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
      payments: ws.payments,
      supportTickets: ws.supportTickets,
      notifications: ws.notifications,
    });

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    if (err instanceof PortalServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("[GET /api/portal/export]", err);
    return NextResponse.json(
      { error: "تعذر تجهيز ملف التصدير." },
      { status: 500 }
    );
  }
}
