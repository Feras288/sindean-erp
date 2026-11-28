import type { Metadata } from "next";
import { SettingsWorkspaceClient } from "@/components/settings/SettingsWorkspaceClient";
import { SETTINGS_ROLE_PERMISSIONS } from "@/domain/settings/config";
import type { SettingsRoleKey, SettingsTabKey } from "@/domain/settings/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getSettingsWorkspace } from "@/lib/db/settings-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "إعدادات المصنع العامة والنظام",
  description:
    "مركز التحكم الموحد لهوية مصنع سنديان (الرياض)، ساعات العمل والورديات، عتبات المحطات الخمس والركود، سياسات المالية والمخزون والتتبع العام، والنسخ الاحتياطي.",
};

const VALID_TABS = new Set<SettingsTabKey>([
  "identity",
  "calendar",
  "operations",
  "finance_inventory",
  "tracking_comms",
  "backups_audit",
]);

interface SettingsPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
  }>;
}

const VALID_ROLES = new Set<SettingsRoleKey>(
  Object.keys(SETTINGS_ROLE_PERMISSIONS) as SettingsRoleKey[]
);

export default async function SettingsPage({ searchParams }: SettingsPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<SettingsRoleKey>({
    currentPath: "/settings",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "identity").toLowerCase() as SettingsTabKey;
  const initialTab: SettingsTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "identity";

  const initialWorkspace = await getSettingsWorkspace(auth.effectiveRole);

  return (
    <SettingsWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
    />
  );
}
