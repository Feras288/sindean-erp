import Link from "next/link";
import React from "react";

export default function ProductNotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center px-4 text-center space-y-5">
      <span className="rounded-full bg-bronze-500/15 px-3.5 py-1 font-mono text-xs font-bold text-bronze-700">
        404 • SINDEAN CATALOG
      </span>
      <h1 className="font-display text-3xl font-bold text-oak-ink">
        لم يتم العثور على سلسلة الباب المطلوبة
      </h1>
      <p className="max-w-md text-sm text-oak-muted">
        قد يكون رابط المنتج غير مكتمل أو تم تحديث رمز الصنف. يمكنك تصفح جميع سلاسل أبواب WPC المتوفرة في الكتالوج المتقدم.
      </p>
      <div className="flex gap-3">
        <Link
          href="/catalog"
          className="rounded-2xl bg-oak-ink px-6 py-3 text-xs font-bold text-white hover:bg-bronze-600 transition-colors"
        >
          العودة إلى الكتالوج المتقدم
        </Link>
        <Link
          href="/"
          className="rounded-2xl border border-stone-sand bg-white px-6 py-3 text-xs font-bold text-oak-ink hover:border-bronze-500 transition-colors"
        >
          الصفحة الرئيسية
        </Link>
      </div>
    </div>
  );
}
