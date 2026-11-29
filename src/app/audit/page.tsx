import type { Metadata } from "next";
import { AuditWorkspaceClient } from "@/components/audit/AuditWorkspaceClient";
import type {
  AuditEntityType,
  AuditPeriodPreset,
  AuditRoleKey,
} from "@/domain/audit/types";
import { resolveAuditWindowSinceIso } from "@/domain/audit/engine";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getAuditWorkspace } from "@/lib/db/audit-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "سجل التدقيق المركزي وتتبع التغييرات",
  description:
    "المركز الموحد لاستعراض التاريخ الموثق للعمليات والتغييرات في مصنع سنديان لأبواب WPC — مقارنة قبل وبعد، تتبع تاريخ الكيانات، وربط الأحداث المتسلسلة.",
};

const VALID_ROLES = new Set<AuditRoleKey>([
  "factory_manager",
  "production_manager",
  "finance_officer",
  "warehouse_manager",
  "sales_rep",
  "distributor",
  "customer",
]);

const VALID_PERIODS = new Set<AuditPeriodPreset>([
  "today",
  "last_7d",
  "last_30d",
  "this_month",
  "all",
  "custom",
]);

const VALID_ENTITIES = new Set<AuditEntityType>([
  "ORDER",
  "DOOR",
  "MATERIAL",
  "PAYMENT",
  "RULE",
  "MODEL",
  "STATION",
  "USER",
  "TEMPLATE",
  "DOCUMENT",
]);

interface AuditPageProps {
  searchParams: Promise<{
    role?: string;
    period?: string;
    q?: string;
    orderId?: string;
    entityId?: string;
    entityType?: string;
    eventId?: string;
    demo?: string;
  }>;
}

export default async function AuditPage({ searchParams }: AuditPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<AuditRoleKey>({
    currentPath: "/audit",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawPeriod = (sp.period ?? "last_30d").toLowerCase() as AuditPeriodPreset;
  const initialPeriod: AuditPeriodPreset = VALID_PERIODS.has(rawPeriod)
    ? rawPeriod
    : "last_30d";

  const rawEntityType = (sp.entityType ?? "").toUpperCase() as AuditEntityType;
  const initialEntityType: AuditEntityType | undefined = VALID_ENTITIES.has(
    rawEntityType
  )
    ? rawEntityType
    : undefined;

  const resolvedOrderId = sp.orderId?.trim() || null;
  const effectivePeriod: AuditPeriodPreset =
    resolvedOrderId && !sp.period ? "all" : initialPeriod;

  // P1: only the window needed by the initial period (or the deep-linked order's full trail)
  // is loaded and serialized into the RSC payload — never the whole ledger.
  const initialWorkspace = await getAuditWorkspace(auth.effectiveRole, {
    sinceIso: resolveAuditWindowSinceIso({
      preset: effectivePeriod === "custom" ? "last_30d" : effectivePeriod,
      referenceNowIso: new Date().toISOString(),
    }),
    relatedOrderId: resolvedOrderId,
  });

  return (
    <AuditWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialPeriod={effectivePeriod}
      initialSearch={sp.q ?? resolvedOrderId ?? ""}
      initialEntityId={sp.entityId ?? null}
      initialEntityType={initialEntityType}
      initialEventId={sp.eventId ?? null}
      initialDemoMode={resolveDemoFlag(sp.demo)}
    />
  );
}
