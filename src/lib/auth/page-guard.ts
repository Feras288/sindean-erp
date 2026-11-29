import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { resolveRoleDefinition } from "@/domain/auth/roles";
import {
  tryMapSessionRoleToModule,
  verifyLivePlatformSessionFromToken,
  type LiveAuthActorContext,
} from "@/lib/auth/api-guard";
import {
  PLATFORM_SESSION_COOKIE,
  type PlatformSessionPayload,
} from "@/lib/auth/session";
import { isProductionAuthEnforced } from "@/lib/runtime/demo-guard";

const EXTERNAL_ROLES = new Set<string>(["distributor", "customer"]);

export interface PageAuthGuardOptions<TRole extends string> {
  /** Path used for `/login?next=...` redirect when unauthenticated. */
  currentPath: string;
  /** Optional untrusted `?role=` query parameter (strictly IGNORED in enforced mode and for real external sessions). */
  requestedRole?: string | null;
  /** Valid role keys accepted by this screen's workspace service. */
  validRoles?: ReadonlySet<TRole> | readonly TRole[];
  /** Fallback role ONLY used in non-enforced dev/test mode when no session exists. */
  defaultRole: TRole;
  /** If true, external roles (`distributor`/`customer`) are redirected to `/portal`. */
  internalOnly?: boolean;
  /** Optional explicit allowlist of canonical IAM roles permitted on this page in strict mode. */
  allowedRoles?: ReadonlySet<string> | readonly string[];
  /** Only the password-change page itself may be rendered while `mustChangePassword` is set. */
  allowPendingPasswordChange?: boolean;
}

export const PASSWORD_CHANGE_ROUTE = "/account/password";

export interface PageAuthGuardResult<TRole extends string> {
  enforced: boolean;
  effectiveRole: TRole;
  session: PlatformSessionPayload | null;
  actor: LiveAuthActorContext;
}

export type PageAuthDecision<TRole extends string> =
  | { action: "redirect"; destination: string }
  | { action: "allow"; result: PageAuthGuardResult<TRole> };

function buildActor(session: PlatformSessionPayload | null): LiveAuthActorContext {
  const salesRepId = session?.salesScopeId
    ? session.salesScopeId
    : session?.role === "sales_rep"
      ? (session.iamUserId ?? session.userId)
      : null;

  return {
    authenticated: Boolean(session),
    session,
    userId: session?.userId ?? null,
    iamUserId: session?.iamUserId ?? null,
    fullName: session?.fullName ?? null,
    role: session?.role ?? null,
    salesRepId,
    driverId: session?.driverId ?? null,
    assignedStationCode: session?.assignedStationCode ?? null,
    linkedDistributorId: session?.linkedDistributorId ?? null,
    linkedCustomerId: session?.linkedCustomerId ?? null,
  };
}

/**
 * Pure decision function for SSR page authentication & role authorization.
 * Used by `requirePageAuth` and directly unit-testable.
 */
export function resolvePageAuthDecision<TRole extends string>(
  session: PlatformSessionPayload | null,
  options: PageAuthGuardOptions<TRole>,
  enforced = isProductionAuthEnforced()
): PageAuthDecision<TRole> {
  const validSet = options.validRoles
    ? options.validRoles instanceof Set
      ? options.validRoles
      : new Set(options.validRoles)
    : null;
  const allowSet = options.allowedRoles
    ? options.allowedRoles instanceof Set
      ? options.allowedRoles
      : new Set(options.allowedRoles)
    : null;

  const isExternal = Boolean(session && EXTERNAL_ROLES.has(session.role));

  if (enforced) {
    if (!session || session.isDemoSession) {
      return {
        action: "redirect",
        destination: `/login?next=${encodeURIComponent(options.currentPath)}`,
      };
    }

    // P0-2: temporary / published credentials must be replaced before any workspace loads.
    if (session.mustChangePassword && !options.allowPendingPasswordChange) {
      return {
        action: "redirect",
        destination: `${PASSWORD_CHANGE_ROUTE}?next=${encodeURIComponent(options.currentPath)}`,
      };
    }

    if (options.internalOnly && isExternal) {
      return { action: "redirect", destination: "/portal" };
    }

    const homeRoute = resolveRoleDefinition(session.role).targetRoute;

    let effectiveRole: TRole;
    if (validSet) {
      const matched = tryMapSessionRoleToModule(session.role, validSet);
      if (!matched) {
        return { action: "redirect", destination: homeRoute };
      }
      effectiveRole = matched;
    } else {
      effectiveRole = session.role as unknown as TRole;
    }

    if (allowSet && !allowSet.has(session.role) && !allowSet.has(effectiveRole)) {
      return { action: "redirect", destination: homeRoute };
    }

    return {
      action: "allow",
      result: {
        enforced: true,
        effectiveRole,
        session,
        actor: buildActor(session),
      },
    };
  }

  // Non-enforced dev/test mode: still isolate real (non-demo) external sessions strictly
  if (session && isExternal && !session.isDemoSession) {
    if (options.internalOnly) {
      return { action: "redirect", destination: "/portal" };
    }
    if (validSet) {
      const matched = tryMapSessionRoleToModule(session.role, validSet);
      if (!matched) {
        return { action: "redirect", destination: "/portal" };
      }
      return {
        action: "allow",
        result: {
          enforced: false,
          effectiveRole: matched,
          session,
          actor: buildActor(session),
        },
      };
    }
    return {
      action: "allow",
      result: {
        enforced: false,
        effectiveRole: session.role as unknown as TRole,
        session,
        actor: buildActor(session),
      },
    };
  }

  // Dev / Preview / Automated Tests mode
  const reqRole = (options.requestedRole ?? "").trim().toLowerCase() as TRole;
  let effectiveRole: TRole;
  if (reqRole && (!validSet || validSet.has(reqRole))) {
    effectiveRole = reqRole;
  } else if (session) {
    effectiveRole = validSet
      ? (tryMapSessionRoleToModule(session.role, validSet) ?? options.defaultRole)
      : (session.role as unknown as TRole);
  } else {
    effectiveRole = options.defaultRole;
  }

  return {
    action: "allow",
    result: {
      enforced: false,
      effectiveRole,
      session,
      actor: buildActor(session),
    },
  };
}

/**
 * Unified Server Component (SSR) live-session & RBAC guard for ALL SINDEAN pages.
 *
 * - Always validates the signed `sindean_session` cookie against PostgreSQL
 *   (`IamUserSession`, `IamUser.status`, `AuthAuditLog`) so disabled users and
 *   revoked sessions are blocked IMMEDIATELY on SSR navigation (P0-2 + P1-1).
 * - Never loads any database workspace before verifying authorization.
 * - Strictly ignores `?role=` / `?userId=` tampering in enforced production mode.
 */
export async function requirePageAuth<TRole extends string = string>(
  options: PageAuthGuardOptions<TRole>
): Promise<PageAuthGuardResult<TRole>> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(PLATFORM_SESSION_COOKIE)?.value;
  const session = await verifyLivePlatformSessionFromToken(rawToken);

  const decision = resolvePageAuthDecision(session, options);
  if (decision.action === "redirect") {
    redirect(decision.destination);
  }

  return decision.result;
}
