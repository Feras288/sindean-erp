import { NextResponse } from "next/server";
import type { AnySindeanRoleKey } from "@/domain/auth/roles";
import {
  getPlatformSessionFromRequest,
  verifyPlatformSession,
  type PlatformSessionPayload,
} from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { isProductionAuthEnforced } from "@/lib/runtime/demo-guard";

export interface LiveAuthActorContext {
  authenticated: boolean;
  session: PlatformSessionPayload | null;
  userId: string | null;
  iamUserId: string | null;
  fullName: string | null;
  role: AnySindeanRoleKey | null;
  salesRepId: string | null;
  driverId: string | null;
  assignedStationCode: string | null;
  linkedDistributorId: string | null;
  linkedCustomerId: string | null;
}

const EXTERNAL_ROLES = new Set<string>(["distributor", "customer"]);

/**
 * Verifies a signed `sindean_session` token AND validates live account/session
 * state against PostgreSQL (`IamUserSession` + `IamUser`) so that disabling a user
 * or revoking a session in Screen 18 `/users` takes effect IMMEDIATELY.
 */
export async function verifyLivePlatformSessionFromToken(
  rawToken: string | undefined | null
): Promise<PlatformSessionPayload | null> {
  const session = verifyPlatformSession(rawToken);
  if (!session) return null;

  // Reject demo sessions when strict production auth is enforced
  if (isProductionAuthEnforced() && session.isDemoSession) {
    return null;
  }

  // Enforce real-time server-side revocation & disabled account guard against PostgreSQL
  if (session.sessionId || session.iamUserId) {
    try {
      if (session.sessionId) {
        const dbSession = await prisma.iamUserSession.findUnique({
          where: { sessionId: session.sessionId },
          include: { user: true },
        });
        // If session exists and was revoked or expired, reject immediately!
        if (dbSession) {
          if (dbSession.status !== "active") return null;
          if (dbSession.user.status === "disabled") return null;
          return {
            ...session,
            fullName: dbSession.user.fullName,
            role: dbSession.user.roleId as AnySindeanRoleKey,
            iamUserId: dbSession.user.userId,
            salesScopeId: dbSession.user.salesScopeId,
            assignedStationCode: dbSession.user.assignedStationCode,
            linkedDistributorId: dbSession.user.linkedDistributorId,
            linkedCustomerId: dbSession.user.linkedCustomerId,
            mustChangePassword: dbSession.user.mustChangePassword,
          };
        }
        // If no IamUserSession row exists (legacy User-only session), check explicit revocation log & User.isActive
        const revokedLog = await prisma.authAuditLog.findFirst({
          where: {
            eventType: "SESSION_REVOKED",
            identifier: session.sessionId,
          },
          select: { id: true },
        });
        if (revokedLog) return null;

        if (!session.iamUserId) {
          const legacyUser = await prisma.user.findUnique({
            where: { id: session.userId },
            select: { isActive: true },
          });
          if (legacyUser && !legacyUser.isActive) return null;
        } else if (isProductionAuthEnforced()) {
          return null;
        }
      }

      if (session.iamUserId) {
        const iamUser = await prisma.iamUser.findUnique({
          where: { userId: session.iamUserId },
        });
        if (iamUser) {
          if (iamUser.status === "disabled") return null;
          return {
            ...session,
            fullName: iamUser.fullName,
            role: iamUser.roleId as AnySindeanRoleKey,
            salesScopeId: iamUser.salesScopeId,
            assignedStationCode: iamUser.assignedStationCode,
            linkedDistributorId: iamUser.linkedDistributorId,
            linkedCustomerId: iamUser.linkedCustomerId,
            mustChangePassword: iamUser.mustChangePassword,
          };
        }
      }
    } catch {
      // Fail closed when strict production auth is enforced; fail open only in non-DB isolated unit tests
      if (isProductionAuthEnforced()) {
        return null;
      }
    }
  }

  return session;
}

export async function verifyLivePlatformSession(
  request: Request
): Promise<PlatformSessionPayload | null> {
  const baseSession = getPlatformSessionFromRequest(request);
  if (!baseSession) return null;

  const cookieHeader = request.headers.get("cookie") ?? "";
  let rawToken: string | null = null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith("sindean_session=")) {
      rawToken = decodeURIComponent(trimmed.slice("sindean_session=".length));
      break;
    }
  }
  return verifyLivePlatformSessionFromToken(rawToken);
}

/**
 * Maps canonical IAM roles (e.g. `warehouse_officer`, `coordinator`) into a screen's
 * specific role union cleanly, preventing broken fallbacks when role aliases differ across modules.
 */
const GLOBAL_ROLE_ALIASES: Record<string, string[]> = {
  factory_manager: ["factory_manager", "admin", "system_admin"],
  production_manager: ["production_manager", "operations_manager", "delivery_coordinator"],
  coordinator: ["coordinator", "order_coordinator", "delivery_coordinator"],
  sales_rep: ["sales_rep", "sales"],
  station_worker: ["station_worker", "worker", "operator"],
  finance_officer: ["finance_officer", "finance", "accountant"],
  warehouse_officer: ["warehouse_officer", "warehouse_keeper", "warehouse_manager", "warehouse", "inventory_manager"],
  quality_inspector: ["quality_inspector", "quality"],
  distributor: ["distributor"],
  customer: ["customer"],
};

/**
 * Attempts to map a canonical IAM role into a screen's accepted role union
 * strictly via exact match or canonical alias. Returns `null` when the role
 * is NOT permitted in that module — NEVER silently promotes to a fallback role!
 */
export function tryMapSessionRoleToModule<TRole extends string>(
  sessionRole: string,
  validRoles: ReadonlySet<TRole> | readonly TRole[]
): TRole | null {
  const validSet = validRoles instanceof Set ? validRoles : new Set(validRoles);
  const direct = sessionRole.trim().toLowerCase() as TRole;
  if (validSet.has(direct)) return direct;

  const aliases = GLOBAL_ROLE_ALIASES[direct] ?? [];
  for (const candidate of aliases) {
    if (validSet.has(candidate as TRole)) {
      return candidate as TRole;
    }
  }
  return null;
}

export function mapSessionRoleToModule<TRole extends string>(
  sessionRole: string,
  validRoles: ReadonlySet<TRole> | readonly TRole[],
  fallbackRole: TRole
): TRole {
  return tryMapSessionRoleToModule(sessionRole, validRoles) ?? fallbackRole;
}

export interface ApiAuthGuardOptions<TRole extends string> {
  /** Requested role from query/body (strictly IGNORED in production auth mode and for external sessions). */
  requestedRole?: string | null;
  /** Valid role keys accepted by this API module. */
  validRoles?: ReadonlySet<TRole> | readonly TRole[];
  /** Default role when running in non-enforced dev/preview mode with no session. */
  defaultRole?: TRole;
  /** If true, external roles (distributor/customer) are strictly rejected with 403. */
  internalOnly?: boolean;
  /** Optional explicit allowlist of canonical roles (or module roles) permitted in strict auth mode. */
  allowedRoles?: ReadonlySet<string> | readonly string[];
}

export type ApiAuthGuardResult<TRole extends string> =
  | { ok: false; response: NextResponse }
  | {
      ok: true;
      enforced: boolean;
      effectiveRole: TRole;
      actor: LiveAuthActorContext;
    };

/**
 * Unified server-side authentication & RBAC guard for ALL internal SINDEAN API routes.
 *
 * - When `SINDEAN_ENFORCE_AUTH=true`:
 *   1. Requires a valid, non-revoked, active PostgreSQL-backed `sindean_session` (else `401`).
 *   2. Rejects external roles on `internalOnly` endpoints with `403`.
 *   3. Completely ignores untrusted `?role=` / `body.role` client parameters and derives role &
 *      scoping IDs (`salesRepId`, `driverId`, `linkedDistributorId`, `linkedCustomerId`, `assignedStationCode`)
 *      exclusively from the verified session.
 * - When `SINDEAN_ENFORCE_AUTH` is unset (dev / test / demo showcase):
 *   1. Still blocks any logged-in **non-demo** external account (`distributor` / `customer`) from
 *      escalating to an internal role via `?role=` or `body.role`!
 *   2. Otherwise honors `requestedRole` -> `session.role` -> `defaultRole` so existing automated tests
 *      and stakeholder role previews continue to work seamlessly.
 */
export async function resolveApiAuthContext<TRole extends string = string>(
  request: Request,
  options: ApiAuthGuardOptions<TRole> = {}
): Promise<ApiAuthGuardResult<TRole>> {
  const enforced = isProductionAuthEnforced();
  const session = await verifyLivePlatformSession(request);

  if (enforced && !session) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "يرجى تسجيل الدخول للوصول إلى هذا المورد.",
          code: "UNAUTHORIZED",
        },
        { status: 401 }
      ),
    };
  }

  // P0-2: accounts holding a temporary / published credential must change it before
  // touching ANY business API (only /api/auth/* endpoints remain reachable).
  if (enforced && session?.mustChangePassword) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "يجب تغيير كلمة المرور المؤقتة قبل متابعة استخدام المنصة.",
          code: "PASSWORD_CHANGE_REQUIRED",
          redirectTo: "/account/password",
        },
        { status: 403 }
      ),
    };
  }

  const isExternalSession = Boolean(session && EXTERNAL_ROLES.has(session.role));

  // Hard anti-escalation guard: a real external user can NEVER escalate into an internal role
  // even outside strict enforcement mode!
  if (
    session &&
    isExternalSession &&
    (enforced || !session.isDemoSession) &&
    options.internalOnly
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "هذا المورد مخصص لموظفي مصنع سنديان فقط وغير متاح للحسابات الخارجية.",
          code: "FORBIDDEN_EXTERNAL_ROLE",
        },
        { status: 403 }
      ),
    };
  }

  const fallback = (options.defaultRole ?? "factory_manager") as TRole;
  const validSet = options.validRoles
    ? options.validRoles instanceof Set
      ? options.validRoles
      : new Set(options.validRoles)
    : null;

  let effectiveRole: TRole;

  if (enforced && session) {
    // STRICT PRODUCTION MODE:
    // 1. NEVER trust client-supplied `?role=` / `body.role`.
    // 2. NEVER silently fall back to `defaultRole` when the user's role is not in `validRoles`!
    if (validSet) {
      const matched = tryMapSessionRoleToModule(session.role, validSet);
      if (!matched) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              ok: false,
              error:
                "صلاحيات دورك الحالي لا تسمح بالوصول إلى هذه الوحدة أو تنفيذ هذا الإجراء.",
              code: "FORBIDDEN_ROLE",
            },
            { status: 403 }
          ),
        };
      }
      effectiveRole = matched;
    } else {
      effectiveRole = session.role as unknown as TRole;
    }

    if (options.allowedRoles) {
      const allowSet =
        options.allowedRoles instanceof Set
          ? options.allowedRoles
          : new Set(options.allowedRoles);
      if (!allowSet.has(session.role) && !allowSet.has(effectiveRole)) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              ok: false,
              error: "صلاحيات دورك الحالي لا تسمح بتنفيذ هذا الإجراء.",
              code: "FORBIDDEN_ROLE",
            },
            { status: 403 }
          ),
        };
      }
    }
  } else if (session && isExternalSession && !session.isDemoSession) {
    // Real external user can NEVER spoof an internal role or silently fall back to defaultRole
    if (validSet) {
      const matched = tryMapSessionRoleToModule(session.role, validSet);
      if (!matched) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              ok: false,
              error:
                "هذا المورد مخصص لموظفي مصنع سنديان فقط وغير متاح للحسابات الخارجية.",
              code: "FORBIDDEN_EXTERNAL_ROLE",
            },
            { status: 403 }
          ),
        };
      }
      effectiveRole = matched;
    } else {
      effectiveRole = session.role as unknown as TRole;
    }
  } else {
    // Dev / Preview / Automated Tests mode
    const reqRole = (options.requestedRole ?? "").trim().toLowerCase() as TRole;
    if (reqRole && (!validSet || validSet.has(reqRole))) {
      effectiveRole = reqRole;
    } else if (session) {
      effectiveRole = validSet
        ? mapSessionRoleToModule(session.role, validSet, fallback)
        : (session.role as unknown as TRole);
    } else {
      effectiveRole = fallback;
    }
  }

  const salesRepId = session?.salesScopeId
    ? session.salesScopeId
    : session?.role === "sales_rep"
      ? (session.iamUserId ?? session.userId)
      : null;

  const actor: LiveAuthActorContext = {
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

  return {
    ok: true,
    enforced,
    effectiveRole,
    actor,
  };
}
