import { NextResponse } from "next/server";
import {
  extractSessionFromRequest,
  type MesOperatorSession,
} from "@/lib/auth/mes-session";
import {
  isLegacyMesEnabled,
  LEGACY_MES_DISABLED_MESSAGE_AR,
} from "@/lib/runtime/demo-guard";

/** 404 response used when the legacy MES console is disabled (P0-6). */
export function legacyMesDisabledResponse(): NextResponse {
  return NextResponse.json(
    { ok: false, error: "LEGACY_MES_DISABLED", message: LEGACY_MES_DISABLED_MESSAGE_AR },
    { status: 404 }
  );
}

export type LegacyMesGuardResult =
  | { ok: false; response: NextResponse }
  | { ok: true; session: MesOperatorSession };

/** Shared guard for `/api/admin/mes/*` data & mutation routes. */
export function requireLegacyMesSession(request: Request): LegacyMesGuardResult {
  if (!isLegacyMesEnabled()) {
    return { ok: false, response: legacyMesDisabledResponse() };
  }
  const session = extractSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: "UNAUTHORIZED" }, { status: 401 }),
    };
  }
  return { ok: true, session };
}
