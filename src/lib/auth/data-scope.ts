import type { LiveAuthActorContext } from "@/lib/auth/api-guard";

/**
 * Commercial record ownership scope (P0-1 cross-tenant isolation).
 *
 * - Internal factory staff see all commercial CPQ records (`ALL`).
 * - External accounts (`distributor` / `customer`) are strictly limited to records
 *   owned by their linked billing account (`ownerAccountId`) or, when unlinked, by
 *   their own user id (`ownerUserId`). Legacy rows without an owner are NEVER visible
 *   to external accounts.
 */
export type CommercialDataScope =
  | { kind: "ALL" }
  | {
      kind: "ACCOUNT";
      ownerAccountId: string | null;
      ownerUserId: string | null;
    };

const EXTERNAL_ROLES = new Set(["distributor", "customer"]);

export const ALL_COMMERCIAL_SCOPE: CommercialDataScope = { kind: "ALL" };

export function isExternalActor(actor: Pick<LiveAuthActorContext, "role">): boolean {
  return Boolean(actor.role && EXTERNAL_ROLES.has(actor.role));
}

export function resolveCommercialDataScope(
  actor: Pick<
    LiveAuthActorContext,
    "role" | "iamUserId" | "userId" | "linkedDistributorId" | "linkedCustomerId"
  >
): CommercialDataScope {
  if (!isExternalActor(actor)) return ALL_COMMERCIAL_SCOPE;

  const ownerAccountId =
    actor.role === "distributor"
      ? (actor.linkedDistributorId ?? null)
      : (actor.linkedCustomerId ?? null);

  return {
    kind: "ACCOUNT",
    ownerAccountId,
    ownerUserId: actor.iamUserId ?? actor.userId ?? null,
  };
}

/** Owner stamp written onto newly created commercial records. */
export function ownerStampForScope(scope: CommercialDataScope): {
  ownerAccountId: string | null;
  ownerUserId: string | null;
} {
  if (scope.kind === "ALL") return { ownerAccountId: null, ownerUserId: null };
  return {
    ownerAccountId: scope.ownerAccountId,
    ownerUserId: scope.ownerUserId,
  };
}

/**
 * Prisma `where` fragment restricting rows to the caller's ownership scope.
 * Returns an impossible filter when an external scope carries no identity at all.
 */
export function buildOwnerWhere(
  scope: CommercialDataScope
): Record<string, unknown> {
  if (scope.kind === "ALL") return {};
  const or: Record<string, unknown>[] = [];
  if (scope.ownerAccountId) or.push({ ownerAccountId: scope.ownerAccountId });
  if (scope.ownerUserId) or.push({ ownerUserId: scope.ownerUserId });
  if (or.length === 0) return { ownerUserId: "__NO_EXTERNAL_IDENTITY__" };
  return { OR: or };
}

export function canAccessOwnedRecord(
  scope: CommercialDataScope,
  row: { ownerAccountId?: string | null; ownerUserId?: string | null } | null | undefined
): boolean {
  if (!row) return false;
  if (scope.kind === "ALL") return true;
  if (scope.ownerAccountId && row.ownerAccountId === scope.ownerAccountId) return true;
  if (scope.ownerUserId && row.ownerUserId === scope.ownerUserId) return true;
  return false;
}
