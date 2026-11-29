import { NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { getSyncOutboxBacklog } from "@/lib/db/sync-outbox";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Readiness probe for orchestrators / load balancers (P0-7).
 *
 * Returns `200` only when PostgreSQL answers AND at least one Prisma migration has been
 * applied; otherwise `503` so traffic is never routed to an instance that cannot serve
 * requests. Exposes no business data.
 */
export async function GET() {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const migrations = await prisma.$queryRaw<Array<{ applied: bigint }>>`
      SELECT COUNT(*)::bigint AS applied
        FROM "_prisma_migrations"
       WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
    const applied = Number(migrations[0]?.applied ?? 0);
    if (applied === 0) {
      return NextResponse.json(
        { status: "not_ready", database: "connected", migrations: "missing" },
        { status: 503, headers: NO_STORE }
      );
    }
    // Operational signal only (counts, no payloads): projection jobs awaiting retry / dead.
    const outbox = await getSyncOutboxBacklog().catch(() => null);
    return NextResponse.json(
      {
        status: "ready",
        database: "connected",
        migrationsApplied: applied,
        syncOutbox: outbox,
        latencyMs: Date.now() - startedAt,
      },
      { status: 200, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { status: "not_ready", database: "unreachable" },
      { status: 503, headers: NO_STORE }
    );
  }
}
