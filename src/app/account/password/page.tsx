import type { Metadata } from "next";
import { redirect } from "next/navigation";
import React from "react";
import { ChangePasswordClient } from "@/components/auth/ChangePasswordClient";
import { resolveRoleDefinition } from "@/domain/auth/roles";
import { PASSWORD_MIN_LENGTH } from "@/domain/auth/password-policy";
import { requirePageAuth } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تغيير كلمة المرور",
  description: "تغيير كلمة المرور لحسابك في منصة مصنع سنديان.",
  robots: { index: false, follow: false },
};

function sanitizeNext(raw: string | undefined): string | null {
  if (
    typeof raw === "string" &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.startsWith("/login") &&
    !raw.startsWith("/account/password")
  ) {
    return raw;
  }
  return null;
}

export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const auth = await requirePageAuth({
    currentPath: "/account/password",
    defaultRole: "factory_manager",
    allowPendingPasswordChange: true,
  });

  const session = auth.session;
  if (!session || session.isDemoSession) {
    redirect("/login?next=%2Faccount%2Fpassword");
  }

  const homeRoute = resolveRoleDefinition(session.role).targetRoute;

  return (
    <ChangePasswordClient
      fullName={session.fullName}
      mustChangePassword={Boolean(session.mustChangePassword)}
      destination={sanitizeNext(params.next) ?? homeRoute}
      minLength={PASSWORD_MIN_LENGTH}
    />
  );
}
