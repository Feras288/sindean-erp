import type { Metadata } from "next";
import React from "react";
import { LoginExperienceClient } from "@/components/auth/LoginExperienceClient";
import {
  isDemoToolsDisabled,
  isProductionAuthEnforced,
} from "@/lib/runtime/demo-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "تسجيل الدخول",
  description:
    "بوابة تسجيل الدخول الموحدة لمنصة مصنع سنديان (SINDEAN) لأبواب WPC — دخول آمن للموظفين والموزعين والعملاء.",
};

interface LoginPageProps {
  searchParams: Promise<{
    next?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const sp = await searchParams;
  const demoToolsDisabled = isDemoToolsDisabled() || isProductionAuthEnforced();
  const nextPath =
    typeof sp.next === "string" &&
    sp.next.startsWith("/") &&
    !sp.next.startsWith("//") &&
    !sp.next.startsWith("/login")
      ? sp.next
      : null;

  return (
    <LoginExperienceClient
      demoToolsDisabled={demoToolsDisabled}
      nextPath={nextPath}
    />
  );
}
