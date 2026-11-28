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

export async function generateMetadata(props: {
  params: Promise<{ orderCode: string }>;
}): Promise<Metadata> {
  const { orderCode } = await props.params;
  return {
    title: `تفاصيل الطلب ${orderCode}`,
    description:
      "شاشة تفاصيل الطلب 360° لمتابعة الأبواب الفردية، المواصفات المعتمدة، المراجعات، المدفوعات، وسجل العمليات.",
  };
}

export default async function OrderDetailByCodePage(props: {
  params: Promise<{ orderCode: string }>;
  searchParams: Promise<{
    role?: string;
    tab?: string;
    doorId?: string;
    demo?: string;
  }>;
}) {
  const { orderCode } = await props.params;
  const sp = await props.searchParams;
  const decodedCode = decodeURIComponent(orderCode);

  const auth = await requirePageAuth<OrderDetailRoleKey>({
    currentPath: `/orders/${encodeURIComponent(decodedCode)}`,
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
    orderCode: decodedCode,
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
