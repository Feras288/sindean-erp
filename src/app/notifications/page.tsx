import type { Metadata } from "next";
import { NotificationsWorkspaceClient } from "@/components/notifications/NotificationsWorkspaceClient";
import type { NotificationsTabKey } from "@/domain/notifications/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getNotificationsWorkspace } from "@/lib/db/notifications-service";
import { resolveDemoFlag } from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الإشعارات وقوالب واتساب",
  description:
    "مركز الإشعارات الموحد، استوديو قوالب رسائل واتساب مع المعاينة الحية داخل هاتف، وسجل محاولات الإرسال والتدقيق في مصنع سنديان.",
};

const VALID_TABS = new Set<NotificationsTabKey>([
  "notifications",
  "templates",
  "delivery_log",
]);

interface NotificationsPageProps {
  searchParams: Promise<{
    role?: string;
    userId?: string;
    orderId?: string;
    tab?: string;
    demo?: string;
  }>;
}

export default async function NotificationsPage({
  searchParams,
}: NotificationsPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth({
    currentPath: "/notifications",
    requestedRole: sp.role,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const resolvedUserId = auth.enforced
    ? (auth.actor.iamUserId ?? auth.actor.userId)
    : (sp.userId ?? null);

  const initialWorkspace = await getNotificationsWorkspace(
    auth.enforced ? auth.effectiveRole : (sp.role ?? null),
    resolvedUserId
  );

  const rawTab = (sp.tab ?? "notifications").toLowerCase() as NotificationsTabKey;
  let initialTab: NotificationsTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "notifications";

  // Enforce RBAC on initial tab selection
  if (
    initialTab === "templates" &&
    !initialWorkspace.permissions.canManageTemplates
  ) {
    initialTab = "notifications";
  }
  if (
    initialTab === "delivery_log" &&
    !initialWorkspace.permissions.canViewDeliveryLog
  ) {
    initialTab = "notifications";
  }

  const showDemoToolsInitially = resolveDemoFlag(sp.demo);

  return (
    <NotificationsWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
      initialOrderId={sp.orderId ?? null}
      showDemoToolsInitially={showDemoToolsInitially}
    />
  );
}
