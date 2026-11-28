import type { Metadata } from "next";
import { PortalWorkspaceClient } from "@/components/portal/PortalWorkspaceClient";
import type {
  PortalAccountSubTab,
  PortalRoleKey,
  PortalSectionTab,
} from "@/domain/portal/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getPortalWorkspace } from "@/lib/db/portal-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "بوابة الموزع والعميل",
  description:
    "بوابة الخدمة الذاتية لموزعي وعملاء مصنع سنديان لأبواب WPC — متابعة الطلبات وتقدم التصنيع، الاستعلام عن توفر الألوان، المسودات وقوالب الأبواب، كشف الحساب والدفعات، والشكاوى والملاحظات.",
};

const VALID_SECTIONS = new Set<PortalSectionTab>([
  "home",
  "orders",
  "finishes",
  "account",
]);

const VALID_ACCOUNT_TABS = new Set<PortalAccountSubTab>([
  "profile",
  "statement",
  "payments",
  "drafts",
  "templates",
  "support",
]);

interface PortalPageProps {
  searchParams: Promise<{
    role?: string;
    userId?: string;
    tab?: string;
    sub?: string;
    orderId?: string;
    demo?: string;
  }>;
}

export default async function PortalPage({ searchParams }: PortalPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<PortalRoleKey>({
    currentPath: "/portal",
    requestedRole: sp.role,
    validRoles: new Set<PortalRoleKey>(["distributor", "customer"]),
    allowedRoles: ["distributor", "customer"],
    defaultRole: "distributor",
  });

  const strictScope =
    auth.enforced || Boolean(auth.session && !auth.session.isDemoSession);
  const effectiveRole = strictScope
    ? auth.effectiveRole
    : sp.role === "customer" || sp.role === "distributor"
      ? sp.role
      : auth.effectiveRole === "customer"
        ? "customer"
        : "distributor";

  const initialWorkspace = await getPortalWorkspace({
    role: effectiveRole,
    userId: strictScope
      ? (auth.actor.iamUserId ?? auth.actor.userId)
      : (sp.userId ?? null),
    requestedOrderId: sp.orderId ?? null,
    enforced: strictScope,
    sessionActor: auth.session
      ? {
          userId: auth.actor.userId,
          iamUserId: auth.actor.iamUserId,
          fullName: auth.actor.fullName,
          email: auth.session.email,
          role: auth.session.role,
          linkedDistributorId: auth.actor.linkedDistributorId,
          linkedCustomerId: auth.actor.linkedCustomerId,
        }
      : null,
  });

  const rawTab = (sp.tab ?? "home").toLowerCase() as PortalSectionTab;
  const initialSection: PortalSectionTab = VALID_SECTIONS.has(rawTab)
    ? rawTab
    : "home";

  const rawSub = (sp.sub ?? "profile").toLowerCase() as PortalAccountSubTab;
  const initialAccountSubTab: PortalAccountSubTab = VALID_ACCOUNT_TABS.has(
    rawSub
  )
    ? rawSub
    : "profile";

  // Open order modal initially ONLY if the requested order is genuinely within account scope!
  const requestedOrderAllowed =
    sp.orderId &&
    initialWorkspace.orders.some(
      (o) => o.orderId.toUpperCase() === sp.orderId!.trim().toUpperCase()
    )
      ? sp.orderId.trim().toUpperCase()
      : null;

  return (
    <PortalWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialSection={initialSection}
      initialAccountSubTab={initialAccountSubTab}
      initialOpenOrderCode={requestedOrderAllowed}
      showDemoPanelInitially={resolveDemoFlag(sp.demo)}
    />
  );
}
