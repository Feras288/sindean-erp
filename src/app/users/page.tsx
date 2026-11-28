import type { Metadata } from "next";
import { UsersWorkspaceClient } from "@/components/users/UsersWorkspaceClient";
import { IAM_ROLE_ORDER } from "@/domain/users/config";
import type { IamRoleKey, IamWorkspaceTabKey } from "@/domain/users/types";
import { requirePageAuth } from "@/lib/auth/page-guard";
import { getIamUsersWorkspace } from "@/lib/db/users-service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المستخدمون والأدوار | SINDEAN سنديان",
  description:
    "مركز إدارة الهوية والمستخدمين والأدوار ونطاقات الوصول وربط العمال بالمحطات والموزعين والعملاء وإدارة الجلسات وسجل التدقيق في مصنع سنديان.",
};

const VALID_ROLES = new Set<IamRoleKey>(IAM_ROLE_ORDER);
const VALID_TABS = new Set<IamWorkspaceTabKey>([
  "users",
  "matrix",
  "audit_sessions",
]);

interface UsersPageProps {
  searchParams: Promise<{
    role?: string;
    tab?: string;
  }>;
}

export default async function UsersPage({ searchParams }: UsersPageProps) {
  const sp = await searchParams;
  const auth = await requirePageAuth<IamRoleKey>({
    currentPath: "/users",
    requestedRole: sp.role,
    validRoles: VALID_ROLES,
    allowedRoles: ["factory_manager"],
    defaultRole: "factory_manager",
    internalOnly: true,
  });

  const rawTab = (sp.tab ?? "users").toLowerCase() as IamWorkspaceTabKey;
  const initialTab: IamWorkspaceTabKey = VALID_TABS.has(rawTab)
    ? rawTab
    : "users";

  const initialWorkspace = await getIamUsersWorkspace(auth.effectiveRole);

  return (
    <UsersWorkspaceClient
      initialWorkspace={initialWorkspace}
      initialTab={initialTab}
    />
  );
}
