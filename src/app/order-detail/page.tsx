import type { Metadata } from "next";
import { Order360Client } from "@/components/order-detail/Order360Client";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getOrder360Detail } from "@/lib/db/order-detail-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";
import type {
  OrderDetailRoleKey,
  OrderDetailTabKey,
} from "@/domain/order-detail/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تفاصيل الطلب 360°",
  description:
    "المرجع المركزي لمتابعة دورة حياة الطلب، الأبواب الفردية، المواصفات المعتمدة، المراجعات، والمدفوعات في مصنع سنديان.",
};

const VALID_ROLES = new Set<OrderDetailRoleKey>([
  "factory_manager",
  "production_manager",
  "coordinator",
  "sales_rep",
  "distributor",
  "customer",
]);

const VALID_TABS = new Set<OrderDetailTabKey>([
  "doors",
  "specs",
  "revisions",
  "payments",
  "attachments",
  "documents",
  "notifications",
  "audit",
]);

export default async function OrderDetailAliasPage(props: {
  searchParams: Promise<{
    orderId?: string;
    role?: string;
    tab?: string;
    doorId?: string;
    demo?: string;
  }>;
}) {
  const sp = await props.searchParams;
  const orderCode = (sp.orderId ?? "ORD-2026-0042").trim() || "ORD-2026-0042";
  const auth = await requirePageAuth<OrderDetailRoleKey>({
    currentPath: `/order-detail?orderId=${encodeURIComponent(orderCode)}`,
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });
  const role = auth.effectiveRole;

  const tab: OrderDetailTabKey =
    sp.tab && VALID_TABS.has(sp.tab as OrderDetailTabKey)
      ? (sp.tab as OrderDetailTabKey)
      : "doors";

  const initialResponse = await getOrder360Detail({
    orderCode,
    role,
    salesRepId: auth.actor.salesRepId,
    actorName: auth.actor.fullName,
  });

  return (
    <Order360Client
      initialResponse={initialResponse}
      initialRole={role}
      initialTab={tab}
      initialDoorId={sp.doorId ?? null}
      initialDemoMode={resolveDemoFlag(sp.demo)}
    />
  );
}
