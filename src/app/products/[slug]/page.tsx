import type { Metadata } from "next";
import { notFound } from "next/navigation";
import React from "react";
import { ProductDetailClient } from "@/components/product/ProductDetailClient";
import { DOOR_CATALOG } from "@/data/catalog";
import { getDoorBySlug } from "@/domain/wpc/pricing-engine";

export function generateStaticParams() {
  return DOOR_CATALOG.map((door) => ({ slug: door.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const door = getDoorBySlug(slug);

  if (!door) {
    return {
      title: "المنتج غير موجود",
    };
  }

  return {
    title: `${door.name.ar} (${door.sku})`,
    description: `${door.description.ar} — مواصفات هندسية كاملة وأسعار مصنعية متدرجة للأفراد والمشاريع مع ملف PDF.`,
  };
}

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const door = getDoorBySlug(slug);

  if (!door) {
    notFound();
  }

  return <ProductDetailClient door={door} />;
}
