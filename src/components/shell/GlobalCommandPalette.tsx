"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Compass,
  CornerDownLeft,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import {
  EXECUTIVE_NAV_REGISTRY,
  NAV_SECTIONS,
  type SidebarNavItem,
} from "@/components/dashboard/navigation-registry";
import { renderDetailedNavIcon } from "./nav-icons";

interface QuickEntry {
  id: string;
  kind: "screen" | "action" | "order";
  titleAr: string;
  subtitleAr: string;
  groupLabelAr: string;
  href?: string;
  action?: () => void;
  navItem?: SidebarNavItem;
  badgeText?: string;
  searchText: string;
}

interface GlobalCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeNavId?: string;
  darkMode: boolean;
  onToggleDarkMode?: () => void;
  resolveNavHref?: (item: SidebarNavItem) => string;
}

const QUICK_ORDERS = [
  {
    code: "ORD-2026-0042",
    customerAr: "مؤسسة الريان للمقاولات · 12 باب (7 جاهزة)",
  },
  {
    code: "ORD-2026-0058",
    customerAr: "شركة المدار للتطوير · جاهز للتسليم (حجز مالي)",
  },
  {
    code: "ORD-2026-0051",
    customerAr: "مشاريع النخيل · نقص براويز جزئي",
  },
  {
    code: "ORD-2026-0039",
    customerAr: "بانتظار تصحيح المواصفات الفنية",
  },
];

export function GlobalCommandPalette({
  open,
  onClose,
  activeNavId,
  darkMode,
  onToggleDarkMode,
  resolveNavHref,
}: GlobalCommandPaletteProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLElement | null>>([]);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const sectionLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of NAV_SECTIONS) {
      map.set(s.key, s.labelAr);
    }
    return map;
  }, []);

  const allEntries = useMemo<QuickEntry[]>(() => {
    const screenEntries: QuickEntry[] = EXECUTIVE_NAV_REGISTRY.filter(
      (i) => i.implemented && i.href
    ).map((item) => {
      const href = resolveNavHref ? resolveNavHref(item) : item.href!;
      const groupLabelAr = sectionLabelMap.get(item.section) ?? "المنصة";
      return {
        id: `screen-${item.id}`,
        kind: "screen",
        titleAr: item.labelAr,
        subtitleAr: item.descriptionAr,
        groupLabelAr,
        href,
        navItem: item,
        badgeText: item.id === activeNavId ? "الحالية" : undefined,
        searchText: [
          item.labelAr,
          item.descriptionAr,
          item.screenCode,
          groupLabelAr,
          ...item.keywordsAr,
        ]
          .join(" ")
          .toLowerCase(),
      };
    });

    const quickOrderEntries: QuickEntry[] = QUICK_ORDERS.map((ord) => ({
      id: `order-${ord.code}`,
      kind: "order",
      titleAr: `فتح ملف الطلب ${ord.code} (360°)`,
      subtitleAr: ord.customerAr,
      groupLabelAr: "وصول سريع للطلبات المرجعية",
      href: `/orders/${encodeURIComponent(ord.code)}`,
      badgeText: ord.code,
      searchText: `${ord.code} ${ord.customerAr} طلب تفاصيل 360`.toLowerCase(),
    }));

    const actionEntries: QuickEntry[] = [
      {
        id: "action-new-order",
        kind: "action",
        titleAr: "إنشاء طلب أبواب WPC جديد",
        subtitleAr: "فتح معالج التكوين والتسعير الفوري (CPQ)",
        groupLabelAr: "إجراءات سريعة",
        href: "/configurator",
        badgeText: "جديد",
        searchText: "انشاء إنشاء طلب جديد باب cpq configurator".toLowerCase(),
      },
      {
        id: "action-storefront",
        kind: "action",
        titleAr: "زيارة الواجهة العامة والمتجر",
        subtitleAr: "الصفحة الرئيسية للعملاء والكتالوج العام وحاسبة التسعير",
        groupLabelAr: "إجراءات سريعة",
        href: "/",
        searchText: "متجر واجهة رئيسية عملاء storefront home".toLowerCase(),
      },
    ];

    if (onToggleDarkMode) {
      actionEntries.push({
        id: "action-toggle-theme",
        kind: "action",
        titleAr: darkMode
          ? "التبديل إلى الوضع النهاري الفاتح"
          : "التبديل إلى الوضع الليلي الداكن",
        subtitleAr: "يُحفظ التفضيل تلقائياً عبر جميع شاشات منصة سنديان",
        groupLabelAr: "إجراءات سريعة",
        action: () => {
          onToggleDarkMode();
          onClose();
        },
        searchText: "مظهر ثيم ليلي نهاري داكن فاتح dark light theme".toLowerCase(),
      });
    }

    return [...actionEntries, ...screenEntries, ...quickOrderEntries];
  }, [activeNavId, darkMode, onClose, onToggleDarkMode, resolveNavHref, sectionLabelMap]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return allEntries.slice(0, 14);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    return allEntries
      .filter((entry) => tokens.every((t) => entry.searchText.includes(t)))
      .slice(0, 16);
  }, [allEntries, query]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length > 0 ? (i + 1) % filtered.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter") {
        const el = itemRefs.current[activeIndex];
        if (el) {
          e.preventDefault();
          el.click();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, filtered.length, activeIndex]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="الانتقال السريع والبحث في منصة سنديان"
      data-testid="sindean-global-command-palette"
      className="no-print fixed inset-0 z-[70] flex items-start justify-center bg-black/55 px-3 pt-16 backdrop-blur-xs sm:pt-24"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl ${
          darkMode
            ? "border-[#322B25] bg-[#181512] text-[#FAF8F5]"
            : "border-[#E3D9CB] bg-white text-[#171412]"
        }`}
      >
        {/* Search Input Header */}
        <div
          className={`flex items-center gap-3 border-b px-4 py-3.5 ${
            darkMode ? "border-[#2D2722]" : "border-[#EAE2D6]"
          }`}
        >
          <Search className="h-4.5 w-4.5 shrink-0 text-[#B87A3D]" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="sindean-command-input"
            placeholder="انتقل لأي شاشة أو طلب (مثل: المخزون، الجودة، المدفوعات، ORD-2026-0042)..."
            className={`w-full bg-transparent text-sm font-medium outline-none ${
              darkMode
                ? "text-white placeholder:text-stone-400"
                : "text-[#171412] placeholder:text-[#7A6F64]"
            }`}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الانتقال السريع"
            className={`rounded-lg p-1.5 transition cursor-pointer ${
              darkMode
                ? "text-stone-400 hover:bg-stone-800 hover:text-white"
                : "text-stone-500 hover:bg-[#F2EDE6] hover:text-[#171412]"
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results List */}
        <div className="sindean-surface-scroll max-h-[60vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#7A6F64] dark:text-stone-400">
              لا توجد شاشات أو أوامر مطابقة لـ «{query}»
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((entry, idx) => {
                const isSelected = idx === activeIndex;
                const rowCls = `flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-right transition cursor-pointer ${
                  isSelected
                    ? "bg-[#0E6B4E] text-white shadow-xs"
                    : darkMode
                      ? "text-stone-200 hover:bg-white/6"
                      : "text-[#171412] hover:bg-[#F5F1EB]"
                }`;

                const inner = (
                  <>
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isSelected
                            ? "bg-white/15 text-white"
                            : darkMode
                              ? "bg-[#241F1B] text-[#D19A5E]"
                              : "bg-[#F2EDE6] text-[#99612B]"
                        }`}
                      >
                        {entry.navItem ? (
                          renderDetailedNavIcon(
                            entry.navItem.detailedIcon,
                            "h-4 w-4"
                          )
                        ) : entry.id === "action-new-order" ? (
                          <Plus className="h-4 w-4" />
                        ) : entry.id === "action-toggle-theme" ? (
                          darkMode ? (
                            <Sun className="h-4 w-4" />
                          ) : (
                            <Moon className="h-4 w-4" />
                          )
                        ) : entry.kind === "order" ? (
                          <Compass className="h-4 w-4" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-xs font-bold sm:text-[13px]">
                            {entry.titleAr}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                              isSelected
                                ? "bg-white/18 text-white"
                                : darkMode
                                  ? "bg-white/8 text-stone-400"
                                  : "bg-[#EFEAE1] text-[#5C534B]"
                            }`}
                          >
                            {entry.groupLabelAr}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 truncate text-[11px] ${
                            isSelected
                              ? "text-emerald-100"
                              : darkMode
                                ? "text-stone-400"
                                : "text-[#5C534B]"
                          }`}
                        >
                          {entry.subtitleAr}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {entry.badgeText && (
                        <span
                          dir="ltr"
                          className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-[#0E6B4E]/12 text-[#0E6B4E] dark:text-emerald-300"
                          }`}
                        >
                          {entry.badgeText}
                        </span>
                      )}
                      <ArrowLeft
                        className={`h-3.5 w-3.5 ${
                          isSelected ? "text-white" : "opacity-40"
                        }`}
                      />
                    </div>
                  </>
                );

                if (entry.href) {
                  return (
                    <Link
                      key={entry.id}
                      href={entry.href}
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => onClose()}
                      className={rowCls}
                    >
                      {inner}
                    </Link>
                  );
                }

                return (
                  <button
                    key={entry.id}
                    type="button"
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => entry.action?.()}
                    className={rowCls}
                  >
                    {inner}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Keyboard Hints */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2 text-[11px] ${
            darkMode
              ? "border-[#2D2722] bg-[#14110F] text-stone-400"
              : "border-[#EAE2D6] bg-[#FAF8F5] text-[#5C534B]"
          }`}
        >
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="h-3 w-3 text-[#B87A3D]" />
              <span>فتح</span>
            </span>
            <span>↑↓ للتنقل</span>
            <span>ESC للإغلاق</span>
          </div>
          <span className="font-mono text-[10px] text-[#99612B] dark:text-[#D19A5E]">
            SINDEAN Quick Jump · 25 شاشة
          </span>
        </div>
      </div>
    </div>
  );
}
