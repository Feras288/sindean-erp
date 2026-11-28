"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Command, LayoutGrid, Search, X } from "lucide-react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import {
  EXECUTIVE_NAV_REGISTRY,
  NAV_SECTIONS,
} from "@/components/dashboard/navigation-registry";
import { cn } from "@/lib/cn";
import { GlobalCommandPalette } from "./GlobalCommandPalette";
import { renderDetailedNavIcon } from "./nav-icons";

interface SindeanNavDrawerTriggerProps {
  activeNavId: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  variant?: "dark-header" | "light-header";
  /** Use glove-friendly 48px height on industrial shop-floor tablets (Screen 11) */
  size?: "default" | "tall";
  /** Optional quick return button shown at top of drawer (e.g. Back to Production Board from Station 11) */
  quickReturnLink?: {
    href: string;
    labelAr: string;
  };
}

/**
 * Compact App Switcher Drawer + Ctrl+K Quick Jump trigger for focused
 * full-canvas studios and shop-floor terminals so users enjoy the exact
 * same grouped SINDEAN navigation without sacrificing horizontal canvas space.
 */
export function SindeanNavDrawerTrigger({
  activeNavId,
  darkMode = false,
  onToggleDarkMode,
  variant = "dark-header",
  size = "default",
  quickReturnLink,
}: SindeanNavDrawerTriggerProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [filterText, setFilterText] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const q = filterText.trim().toLowerCase();

  const btnCls =
    variant === "dark-header"
      ? "border-white/15 bg-white/8 text-stone-100 hover:border-[#D19A5E]/60 hover:bg-white/14"
      : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D]";

  const heightCls = size === "tall" ? "min-h-[48px] px-3" : "h-9 px-2.5";

  return (
    <>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="فتح قائمة جميع شاشات منصة سنديان"
          title="قائمة شاشات منصة سنديان"
          data-testid="sindean-nav-drawer-trigger"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border text-xs font-bold transition cursor-pointer",
            heightCls,
            btnCls
          )}
        >
          <LayoutGrid className="h-4 w-4 text-[#D19A5E]" />
          <span className="hidden sm:inline">الشاشات</span>
        </button>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          aria-label="الانتقال السريع بين الشاشات (Ctrl+K)"
          title="الانتقال السريع (Ctrl+K)"
          className={cn(
            "hidden md:inline-flex items-center gap-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer",
            heightCls,
            btnCls
          )}
        >
          <Search className="h-3.5 w-3.5 text-[#D19A5E]" />
          <kbd
            dir="ltr"
            className="inline-flex items-center gap-0.5 rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px]"
          >
            <Command className="h-2.5 w-2.5" />K
          </kbd>
        </button>
      </div>

      {/* Unified Dark Charcoal Navigation Drawer */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="قائمة تنقل منصة سنديان"
          className="no-print fixed inset-0 z-[65] flex bg-black/55 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-72 max-w-[85vw] flex-col border-l border-[#2A241F] bg-[#171412] text-stone-100 shadow-2xl"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
              <Link href="/dashboard" onClick={() => setDrawerOpen(false)}>
                <SindeanLogo variant="light" />
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="إغلاق القائمة"
                className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {quickReturnLink && (
              <div className="px-3 pt-3">
                <Link
                  href={quickReturnLink.href}
                  onClick={() => setDrawerOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-3 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#0B5A41]"
                >
                  <span>{quickReturnLink.labelAr}</span>
                </Link>
              </div>
            )}

            <div className="px-3 pt-3 pb-1">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                <input
                  type="search"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder="تصفية الشاشات..."
                  className="w-full rounded-xl border border-white/10 bg-[#221E1B] py-1.5 pr-8 pl-2.5 text-[11.5px] text-stone-100 placeholder:text-stone-500 outline-none focus:border-[#D19A5E]/70"
                />
              </div>
            </div>

            <nav className="sindean-sidebar-scroll flex-1 space-y-3 overflow-y-auto px-2.5 py-3">
              {NAV_SECTIONS.map((sec) => {
                const items = EXECUTIVE_NAV_REGISTRY.filter((i) => {
                  if (i.section !== sec.key || !i.implemented || !i.href)
                    return false;
                  if (!q) return true;
                  return [i.labelAr, i.descriptionAr, ...i.keywordsAr]
                    .join(" ")
                    .toLowerCase()
                    .includes(q);
                });
                if (items.length === 0) return null;
                return (
                  <div key={sec.key} className="space-y-1">
                    <div className="px-2 py-0.5 text-[10.5px] font-bold text-stone-400">
                      {sec.labelAr}
                    </div>
                    <ul className="space-y-0.5">
                      {items.map((item) => {
                        const isActive = item.id === activeNavId;
                        return (
                          <li key={item.id}>
                            <Link
                              href={item.href!}
                              onClick={() => setDrawerOpen(false)}
                              aria-current={isActive ? "page" : undefined}
                              className={cn(
                                "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition",
                                isActive
                                  ? "bg-[#0E6B4E] text-white"
                                  : "text-stone-300 hover:bg-white/[0.07] hover:text-white"
                              )}
                            >
                              {renderDetailedNavIcon(
                                item.detailedIcon,
                                cn(
                                  "h-4 w-4 shrink-0",
                                  isActive ? "text-white" : "text-stone-400"
                                )
                              )}
                              <span className="truncate">{item.labelAr}</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      <GlobalCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        activeNavId={activeNavId}
        darkMode={darkMode}
        onToggleDarkMode={onToggleDarkMode}
      />
    </>
  );
}
