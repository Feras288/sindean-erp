import type { Metadata } from "next";
import React from "react";
import { CatalogPageClient } from "@/components/catalog/CatalogPageClient";

export const metadata: Metadata = {
  title: "الكتالوج المتقدم لأبواب WPC والأسعار المتدرجة",
  description:
    "تصفح جميع سلاسل أبواب WPC من مصنع سنديان السعودي مع فلاتر العزل الصوتي dB، السماكة، الألوان، محاكي الكميات للأسعار المتدرجة، والمقارنة المباشرة.",
};

export default function CatalogPage() {
  return <CatalogPageClient />;
}
