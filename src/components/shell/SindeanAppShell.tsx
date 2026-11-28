"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronLeft,
  Command,
  Menu,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Sun,
  X,
} from "lucide-react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import {
  EXECUTIVE_NAV_REGISTRY,
  NAV_SECTIONS,
  type NavSectionKey,
  type SidebarNavItem,
} from "@/components/dashboard/navigation-registry";
import { cn } from "@/lib/cn";
import { GlobalCommandPalette } from "./GlobalCommandPalette";
import { renderDetailedNavIcon } from "./nav-icons";
import {
  SindeanHeaderIdentityRole,
  type SindeanRoleOption,
  type SindeanRoleSwitcherConfig,
} from "./SindeanHeaderIdentityRole";
import {
  SindeanHeaderNotifications,
  type SindeanHeaderNotificationsConfig,
  type SindeanLocalAlertItem,
} from "./SindeanHeaderNotifications";
import {
  useSyncedDarkMode,
  useSyncedSidebarCollapsed,
} from "./useSindeanShellState";

export type {
  SindeanRoleOption,
  SindeanRoleSwitcherConfig,
  SindeanHeaderNotificationsConfig,
  SindeanLocalAlertItem,
};

export interface SindeanBreadcrumb {
  label: string;
  href?: string;
  mono?: boolean;
}

export interface SidebarItemBadge {
  text: string;
  tone?: "danger" | "warning" | "bronze" | "emerald";
}

export interface SindeanAppShellProps {
  /** Active item id matching EXECUTIVE_NAV_REGISTRY[].id */
  activeNavId: string;
  /** Breadcrumb trail after the automatic 'سنديان' root link */
  breadcrumbs: SindeanBreadcrumb[];
  /** Optional subtitle shown subtly under breadcrumbs on wide screens */
  headerSubtitle?: React.ReactNode;
  /** Optional badge shown next to the active breadcrumb */
  headerBadge?: React.ReactNode;
  /** Optional inline search input / popover inside top bar */
  headerSearch?: React.ReactNode;
  /** Screen-specific operational action buttons placed on the end side of the top bar */
  headerActions?: React.ReactNode;
  /** Unified top-bar Identity + Screen Role Switcher config (bound to /api/auth/me + screen RBAC roles) */
  roleSwitcher?: SindeanRoleSwitcherConfig;
  /** Optional fallback viewer display name when unauthenticated */
  viewerName?: string;
  /** Optional fallback role label when screen has no roleSwitcher */
  viewerRoleLabel?: string;
  /** Optional custom logout callback (defaults to PlatformContext.logout) */
  onLogout?: () => Promise<void> | void;
  /** Show unified Identity & Role pill in top bar (default: true) */
  showIdentityMenu?: boolean;
  /** Unified top-bar Live Notifications Bell config (merges screen local alerts + live Screen 19 feed) */
  notifications?: SindeanHeaderNotificationsConfig;
  /** Show unified Live Notifications Bell in top bar (default: true) */
  showLiveNotifications?: boolean;
  /** Optional controlled darkMode (when parent also needs darkMode for internal widgets) */
  darkMode?: boolean;
  /** Optional controlled theme toggle callback */
  onToggleDarkMode?: () => void;
  /** Show unified light/dark theme toggle button in top bar (default: true) */
  showThemeToggle?: boolean;
  /** Optional data-testid for the theme toggle button */
  themeToggleTestId?: string;
  /** Optional data-testid for the desktop sidebar collapse button */
  sidebarCollapseTestId?: string;
  /** Optional contextual href resolver (e.g. preserving ?orderId=ORD-...) */
  resolveNavHref?: (item: SidebarNavItem) => string;
  /** Optional click handler for nav items; return true to handle navigation manually */
  onNavItemClick?: (item: SidebarNavItem) => boolean | void;
  /** Optional badge resolver per sidebar item */
  getNavBadge?: (item: SidebarNavItem) => SidebarItemBadge | null;
  /** Optional compact context card shown at bottom of expanded sidebar */
  sidebarFooterCard?: React.ReactNode;
  /** Desktop breakpoint where persistent sidebar appears (default: 'lg'; 'xl' for wide Kanban; '2xl' for 3-column studios) */
  desktopSidebarBreakpoint?: "lg" | "xl" | "2xl";
  /** Fullscreen bypass (e.g. Wallboard TV mode on Production Board) */
  fullscreenMode?: boolean;
  /** Optional custom Command Palette opener (e.g. Dashboard/Orders enriched search modal) */
  onOpenCommandPalette?: () => void;
  /** Optional data-testid for the Command Palette trigger button */
  commandPaletteTestId?: string;
  /** Hide the top-bar Ctrl+K button if parent already renders its own trigger in headerSearch */
  hideCommandPaletteTrigger?: boolean;
  /** Root container attributes & optional styling overrides */
  rootTestId?: string;
  rootDataTheme?: string;
  rootDataWallboard?: string;
  rootClassName?: string;
  mainClassName?: string;
  /** Content rendered inside the main scroll column */
  children: React.ReactNode;
  /** Optional fixed/bottom elements (mobile tab bar, modals, drawers, toasts) */
  afterMainSlot?: React.ReactNode;
}

export function SindeanAppShell({
  activeNavId,
  breadcrumbs,
  headerSubtitle,
  headerBadge,
  headerSearch,
  headerActions,
  roleSwitcher,
  viewerName,
  viewerRoleLabel,
  onLogout,
  showIdentityMenu = true,
  notifications,
  showLiveNotifications = true,
  darkMode: controlledDarkMode,
  onToggleDarkMode,
  showThemeToggle = true,
  themeToggleTestId,
  sidebarCollapseTestId,
  resolveNavHref,
  onNavItemClick,
  getNavBadge,
  sidebarFooterCard,
  desktopSidebarBreakpoint = "lg",
  fullscreenMode = false,
  onOpenCommandPalette,
  commandPaletteTestId,
  hideCommandPaletteTrigger = false,
  rootTestId,
  rootDataTheme,
  rootDataWallboard,
  rootClassName,
  mainClassName,
  children,
  afterMainSlot,
}: SindeanAppShellProps) {
  const syncedTheme = useSyncedDarkMode(false);
  const { sidebarCollapsed, toggleSidebarCollapsed } =
    useSyncedSidebarCollapsed();

  const darkMode =
    controlledDarkMode !== undefined ? controlledDarkMode : syncedTheme.darkMode;

  const handleToggleTheme = () => {
    if (onToggleDarkMode) {
      onToggleDarkMode();
    } else {
      syncedTheme.toggleDarkMode();
    }
  };

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarFilter, setSidebarFilter] = useState("");
  const [commandOpen, setCommandOpen] = useState(false);
  const activeDesktopLinkRef = useRef<HTMLAnchorElement | null>(null);

  const activeSectionKey = useMemo<NavSectionKey>(() => {
    const match = EXECUTIVE_NAV_REGISTRY.find((i) => i.id === activeNavId);
    return match?.section ?? "command";
  }, [activeNavId]);

  const [openSections, setOpenSections] = useState<
    Record<NavSectionKey, boolean>
  >(() => {
    const initial: Record<NavSectionKey, boolean> = {
      command: true,
      commercial: true,
      production: true,
      supply_finance: true,
      governance: true,
      external: false,
    };
    for (const s of NAV_SECTIONS) {
      initial[s.key] = s.defaultOpen || s.key === activeSectionKey;
    }
    return initial;
  });

  // Always ensure the active screen's section is expanded and scroll active item into view
  useEffect(() => {
    setOpenSections((prev) =>
      prev[activeSectionKey] ? prev : { ...prev, [activeSectionKey]: true }
    );
    activeDesktopLinkRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [activeSectionKey, activeNavId]);

  // Global Ctrl+K / Cmd+K shortcut across every screen using SindeanAppShell
  useEffect(() => {
    if (fullscreenMode || onOpenCommandPalette) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreenMode, onOpenCommandPalette]);

  const handleOpenPalette = () => {
    if (onOpenCommandPalette) {
      onOpenCommandPalette();
    } else {
      setCommandOpen(true);
    }
  };

  const normalizedFilter = sidebarFilter.trim().toLowerCase();

  const groupedSections = useMemo(() => {
    return NAV_SECTIONS.map((sec) => {
      const items = EXECUTIVE_NAV_REGISTRY.filter((item) => {
        if (item.section !== sec.key) return false;
        if (!normalizedFilter) return true;
        const haystack = [
          item.labelAr,
          item.descriptionAr,
          item.screenCode,
          ...item.keywordsAr,
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedFilter);
      });
      return { ...sec, items };
    }).filter((sec) => sec.items.length > 0);
  }, [normalizedFilter]);

  const toggleSection = (key: NavSectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderBadge = (badge: SidebarItemBadge) => {
    const toneClass =
      badge.tone === "danger"
        ? "bg-rose-600 text-white"
        : badge.tone === "warning"
          ? "bg-amber-400 text-[#171412]"
          : badge.tone === "emerald"
            ? "bg-emerald-500/25 text-emerald-200"
            : "bg-[#B87A3D]/30 text-[#F5D6B0]";
    return (
      <span
        dir="ltr"
        className={cn(
          "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-extrabold leading-none",
          toneClass
        )}
      >
        {badge.text}
      </span>
    );
  };

  const renderNavContent = (collapsed: boolean, isMobile: boolean) => (
    <>
      {/* 1-Click Quick New Order CTA + Sidebar Quick Filter */}
      <div className={cn("pt-3 pb-1 space-y-2", collapsed ? "px-2" : "px-3")}>
        <Link
          href="/configurator"
          title="إنشاء طلب أبواب WPC جديد"
          onClick={() => {
            if (isMobile) setMobileNavOpen(false);
          }}
          data-testid={isMobile ? undefined : "sindean-sidebar-new-order"}
          className={cn(
            "flex items-center justify-center gap-2 rounded-xl border border-[#D19A5E]/35 bg-[#0E6B4E] text-xs font-extrabold text-white shadow-sm shadow-black/25 transition hover:bg-[#0B5A41] hover:border-[#D19A5E]/70",
            collapsed ? "mx-auto h-9 w-9 p-0" : "w-full px-3 py-2"
          )}
        >
          <Plus className="h-4 w-4 shrink-0 text-[#F5D6B0]" />
          {!collapsed && <span>طلب أبواب جديد</span>}
        </Link>

        {!collapsed && (
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
            <input
              type="search"
              value={sidebarFilter}
              onChange={(e) => setSidebarFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && sidebarFilter) {
                  e.stopPropagation();
                  setSidebarFilter("");
                }
              }}
              placeholder="تصفية الشاشات..."
              aria-label="تصفية شاشات القائمة الجانبية"
              className="w-full rounded-xl border border-white/10 bg-[#221E1B] py-1.5 pr-8 pl-7 text-[11.5px] text-stone-100 placeholder:text-stone-500 outline-none transition focus:border-[#D19A5E]/70"
            />
            {sidebarFilter.length > 0 && (
              <button
                type="button"
                onClick={() => setSidebarFilter("")}
                aria-label="مسح التصفية"
                className="absolute top-1/2 left-2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Grouped Navigation Tree */}
      <nav
        aria-label="التنقل الرئيسي لمنصة سنديان"
        className="sindean-sidebar-scroll flex-1 space-y-3 overflow-y-auto px-2.5 py-3"
      >
        {groupedSections.length === 0 ? (
          <div className="px-3 py-6 text-center text-[11px] text-stone-500">
            لا توجد شاشات مطابقة
          </div>
        ) : (
          groupedSections.map((sec) => {
            const isOpen =
              collapsed || normalizedFilter.length > 0 || openSections[sec.key];
            const isActiveSection = sec.key === activeSectionKey;
            return (
              <div key={sec.key} className="space-y-1">
                {!collapsed ? (
                  <button
                    type="button"
                    onClick={() => toggleSection(sec.key)}
                    aria-expanded={isOpen}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2 py-1 text-[10.5px] font-bold tracking-wide transition hover:text-[#D19A5E] cursor-pointer",
                      isActiveSection ? "text-[#D19A5E]" : "text-stone-400"
                    )}
                  >
                    <span className="flex items-center gap-1.5">
                      <span>{sec.labelAr}</span>
                      {!isOpen && (
                        <span
                          dir="ltr"
                          className="font-mono text-[9.5px] text-stone-500"
                        >
                          ({sec.items.length})
                        </span>
                      )}
                    </span>
                    <ChevronDown
                      className={cn(
                        "h-3 w-3 transition-transform duration-150",
                        isOpen ? "rotate-0" : "rotate-90"
                      )}
                    />
                  </button>
                ) : (
                  <div
                    className="mx-auto my-1.5 h-px w-7 bg-white/10"
                    aria-hidden="true"
                  />
                )}

                {isOpen && (
                  <ul className="space-y-0.5">
                    {sec.items.map((item) => {
                      const isActive = item.id === activeNavId;
                      const href =
                        item.implemented && item.href
                          ? resolveNavHref
                            ? resolveNavHref(item)
                            : item.href
                          : null;
                      const badge = getNavBadge ? getNavBadge(item) : null;

                      const itemClasses = cn(
                        "group relative flex w-full items-center gap-2.5 rounded-xl text-xs font-semibold transition-all duration-150",
                        collapsed
                          ? "justify-center px-2 py-2.5"
                          : "justify-between px-3 py-2",
                        isActive
                          ? "bg-[#0E6B4E] text-white shadow-sm shadow-black/25"
                          : "text-stone-300 hover:bg-white/[0.07] hover:text-white"
                      );

                      const inner = (
                        <>
                          {isActive && !collapsed && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-1.5 right-0 w-1 rounded-l-full bg-[#D19A5E]"
                            />
                          )}
                          <span
                            className={cn(
                              "flex min-w-0 items-center gap-2.5",
                              collapsed && "justify-center"
                            )}
                          >
                            {renderDetailedNavIcon(
                              item.detailedIcon,
                              cn(
                                "h-4 w-4 shrink-0 transition-colors",
                                isActive
                                  ? "text-white"
                                  : "text-stone-400 group-hover:text-[#D19A5E]"
                              )
                            )}
                            {!collapsed && (
                              <span className="truncate">{item.labelAr}</span>
                            )}
                          </span>
                          {!collapsed && badge && renderBadge(badge)}
                        </>
                      );

                      if (!href) {
                        return (
                          <li key={item.id}>
                            <div
                              title={item.labelAr}
                              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-stone-500"
                            >
                              {renderDetailedNavIcon(
                                item.detailedIcon,
                                "h-4 w-4 shrink-0"
                              )}
                              {!collapsed && (
                                <span className="truncate">{item.labelAr}</span>
                              )}
                            </div>
                          </li>
                        );
                      }

                      if (onNavItemClick) {
                        return (
                          <li key={item.id}>
                            <Link
                              ref={!isMobile && isActive ? activeDesktopLinkRef : undefined}
                              href={href}
                              title={item.labelAr}
                              aria-current={isActive ? "page" : undefined}
                              onClick={(e) => {
                                const handled = onNavItemClick(item);
                                if (handled) {
                                  e.preventDefault();
                                }
                                if (isMobile) setMobileNavOpen(false);
                              }}
                              className={itemClasses}
                            >
                              {inner}
                            </Link>
                          </li>
                        );
                      }

                      return (
                        <li key={item.id}>
                          <Link
                            ref={!isMobile && isActive ? activeDesktopLinkRef : undefined}
                            href={href}
                            title={item.labelAr}
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => {
                              if (isMobile) setMobileNavOpen(false);
                            }}
                            className={itemClasses}
                          >
                            {inner}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Optional Contextual Footer Card + Factory Brand Stamp */}
      {!collapsed && (
        <div className="border-t border-white/10 p-3 space-y-2.5">
          {sidebarFooterCard}
          <div className="flex items-center justify-between gap-2 px-1 text-[10.5px] text-stone-400">
            <div className="min-w-0">
              <div className="truncate font-semibold text-stone-200">
                مصنع سنديان لأبواب WPC
              </div>
              <div className="truncate text-[10px] text-stone-400">
                الرياض · المنطقة الصناعية الثانية
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              LIVE
            </span>
          </div>
        </div>
      )}
    </>
  );

  // Fullscreen wallboard mode bypass
  if (fullscreenMode) {
    return (
      <div
        dir="rtl"
        data-testid={rootTestId}
        data-theme={rootDataTheme ?? (darkMode ? "dark" : "light")}
        data-wallboard={rootDataWallboard}
        className={cn(darkMode && "dark", rootClassName)}
      >
        {children}
        {afterMainSlot}
      </div>
    );
  }

  const desktopShowCls =
    desktopSidebarBreakpoint === "2xl"
      ? "hidden 2xl:flex"
      : desktopSidebarBreakpoint === "xl"
        ? "hidden xl:flex"
        : "hidden lg:flex";
  const mobileShowCls =
    desktopSidebarBreakpoint === "2xl"
      ? "2xl:hidden"
      : desktopSidebarBreakpoint === "xl"
        ? "xl:hidden"
        : "lg:hidden";

  return (
    <div
      dir="rtl"
      data-testid={rootTestId}
      data-theme={rootDataTheme ?? (darkMode ? "dark" : "light")}
      data-wallboard={rootDataWallboard}
      className={cn("w-full max-w-full overflow-x-clip", darkMode && "dark")}
    >
      <div
        className={cn(
          "flex min-h-screen w-full max-w-full overflow-x-clip bg-[#FAF8F5] text-[#171412] transition-colors duration-200 dark:bg-[#12100E] dark:text-[#FAF8F5]",
          rootClassName
        )}
      >
        {/* ================================================================ */}
        {/* UNIFIED ARCHITECTURAL CHARCOAL SIDEBAR (Desktop Sticky Rail)     */}
        {/* ================================================================ */}
        <aside
          aria-label="التنقل الجانبي لمنصة سنديان"
          className={cn(
            "no-print sticky top-0 h-screen shrink-0 flex-col border-l border-[#2A241F] bg-[#171412] text-stone-200 transition-[width] duration-200",
            desktopShowCls,
            sidebarCollapsed ? "w-[74px]" : "w-64"
          )}
        >
          {/* Sidebar Brand Header */}
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3.5">
            {!sidebarCollapsed ? (
              <Link
                href="/dashboard"
                className="min-w-0 rounded-lg focus-visible:outline-none"
              >
                <SindeanLogo variant="light" />
              </Link>
            ) : (
              <Link
                href="/dashboard"
                title="سنديان SINDEAN"
                className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-[#B87A3D]/60 bg-[#221E1B] font-display text-sm font-bold text-[#D19A5E] transition hover:border-[#D19A5E]"
              >
                س
              </Link>
            )}
            {!sidebarCollapsed && (
              <button
                type="button"
                data-testid={sidebarCollapseTestId ?? "sindean-sidebar-collapse"}
                onClick={toggleSidebarCollapsed}
                aria-label="طي القائمة الجانبية"
                title="طي القائمة الجانبية"
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Expand button when collapsed */}
          {sidebarCollapsed && (
            <div className="flex justify-center border-b border-white/10 py-2">
              <button
                type="button"
                data-testid={sidebarCollapseTestId ?? "sindean-sidebar-collapse"}
                onClick={toggleSidebarCollapsed}
                aria-label="توسيع القائمة الجانبية"
                title="توسيع القائمة الجانبية"
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-white/10 hover:text-[#D19A5E] cursor-pointer"
              >
                <PanelRightOpen className="h-4 w-4" />
              </button>
            </div>
          )}

          {renderNavContent(sidebarCollapsed, false)}
        </aside>

        {/* ================================================================ */}
        {/* UNIFIED MOBILE / TABLET SLIDE-OVER DRAWER                        */}
        {/* ================================================================ */}
        {mobileNavOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="قائمة التنقل لمنصة سنديان"
            className={cn(
              "no-print fixed inset-0 z-50 flex bg-black/55 backdrop-blur-[1px]",
              mobileShowCls
            )}
            onClick={() => setMobileNavOpen(false)}
          >
            <div
              className="flex h-full w-72 max-w-[85vw] flex-col border-l border-[#2A241F] bg-[#171412] text-stone-100 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
                <Link
                  href="/dashboard"
                  onClick={() => setMobileNavOpen(false)}
                >
                  <SindeanLogo variant="light" />
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="rounded-lg p-1.5 text-stone-400 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderNavContent(false, true)}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* MAIN WORKSPACE COLUMN                                            */}
        {/* ================================================================ */}
        <div className="flex min-w-0 w-full max-w-full flex-1 flex-col overflow-x-clip">
          {/* UNIFIED STICKY TOP BAR */}
          <header className="no-print sticky top-0 z-30 w-full max-w-full border-b border-[#E3D9CB] bg-white/95 backdrop-blur-md transition-colors dark:border-[#2E2823] dark:bg-[#171412]/95">
            <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-6">
              {/* Start (RTL Right): Mobile Trigger + Clean Breadcrumbs */}
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(true)}
                  aria-label="فتح القائمة الجانبية"
                  className={cn(
                    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer",
                    mobileShowCls
                  )}
                >
                  <Menu className="h-4 w-4" />
                </button>

                <div className="min-w-0">
                  <nav
                    aria-label="مسار التنقل"
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                  >
                    <Link
                      href="/dashboard"
                      className="font-semibold text-[#5C534B] transition hover:text-[#0E6B4E] dark:text-stone-400 dark:hover:text-emerald-300"
                    >
                      سنديان
                    </Link>
                    {breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <React.Fragment key={`${crumb.label}-${idx}`}>
                          <ChevronLeft className="h-3.5 w-3.5 shrink-0 text-[#B8ADA0] dark:text-stone-600" />
                          {crumb.href && !isLast ? (
                            <Link
                              href={crumb.href}
                              dir={crumb.mono ? "ltr" : undefined}
                              className={cn(
                                "font-semibold text-[#5C534B] transition hover:text-[#0E6B4E] dark:text-stone-400 dark:hover:text-emerald-300",
                                crumb.mono && "font-mono"
                              )}
                            >
                              {crumb.label}
                            </Link>
                          ) : (
                            <span
                              dir={crumb.mono ? "ltr" : undefined}
                              className={cn(
                                "truncate font-extrabold text-[#171412] dark:text-white",
                                crumb.mono && "font-mono text-[#0E6B4E] dark:text-emerald-300"
                              )}
                            >
                              {crumb.label}
                            </span>
                          )}
                        </React.Fragment>
                      );
                    })}
                    {headerBadge && (
                      <span className="ms-1 inline-flex items-center">
                        {headerBadge}
                      </span>
                    )}
                  </nav>
                  {headerSubtitle && (
                    <div className="mt-0.5 hidden truncate text-[11px] text-[#5C534B] dark:text-stone-400 sm:block">
                      {headerSubtitle}
                    </div>
                  )}
                </div>
              </div>

              {/* Optional Middle Search Slot */}
              {headerSearch && (
                <div className="flex-1 min-w-[200px] max-w-md hidden md:block">
                  {headerSearch}
                </div>
              )}

              {/* End (RTL Left): Screen Actions + Quick Jump + Unified Bell + Identity/Role + Theme */}
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {headerActions}

                {!hideCommandPaletteTrigger && (
                  <button
                    type="button"
                    data-testid={
                      commandPaletteTestId ?? "sindean-open-command-palette"
                    }
                    onClick={handleOpenPalette}
                    title="الانتقال السريع بين الشاشات والطلبات (Ctrl+K)"
                    aria-label="الانتقال السريع بين الشاشات والطلبات"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#5C534B] transition hover:border-[#B87A3D] hover:text-[#171412] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-300 dark:hover:border-[#D19A5E] dark:hover:text-white cursor-pointer"
                  >
                    <Search className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span className="hidden 2xl:inline">انتقال سريع...</span>
                    <kbd
                      dir="ltr"
                      className="hidden sm:inline-flex items-center gap-0.5 rounded-md border border-[#E3D9CB] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#5C534B] dark:border-[#3D352E] dark:bg-[#171412] dark:text-stone-400"
                    >
                      <Command className="h-2.5 w-2.5" />K
                    </kbd>
                  </button>
                )}

                {(showLiveNotifications || showIdentityMenu || showThemeToggle) && (
                  <span
                    aria-hidden="true"
                    className="hidden h-5 w-px bg-[#E3D9CB] sm:inline-block dark:bg-[#352E28]"
                  />
                )}

                {showLiveNotifications && (
                  <SindeanHeaderNotifications
                    config={notifications}
                    activeRole={roleSwitcher?.value}
                    darkMode={darkMode}
                  />
                )}

                {showIdentityMenu && (
                  <SindeanHeaderIdentityRole
                    roleSwitcher={roleSwitcher}
                    viewerNameOverride={viewerName}
                    viewerRoleLabelOverride={viewerRoleLabel}
                    onLogoutOverride={onLogout}
                    darkMode={darkMode}
                  />
                )}

                {showThemeToggle && (
                  <button
                    type="button"
                    data-testid={themeToggleTestId ?? "sindean-theme-toggle"}
                    onClick={handleToggleTheme}
                    aria-label={
                      darkMode
                        ? "التبديل إلى الوضع النهاري الفاتح"
                        : "التبديل إلى الوضع الليلي الداكن"
                    }
                    title={
                      darkMode ? "الوضع النهاري الفاتح" : "الوضع الليلي الداكن"
                    }
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100 cursor-pointer"
                  >
                    {darkMode ? (
                      <Sun className="h-4 w-4 text-[#D19A5E]" />
                    ) : (
                      <Moon className="h-4 w-4 text-[#5C534B]" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* WORKSPACE BODY */}
          <div className={cn("flex min-w-0 w-full max-w-full flex-1 flex-col overflow-x-clip", mainClassName)}>
            {children}
          </div>
        </div>
      </div>

      {/* Built-in Global Command Palette (when screen does not override) */}
      {!onOpenCommandPalette && (
        <GlobalCommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          activeNavId={activeNavId}
          darkMode={darkMode}
          onToggleDarkMode={handleToggleTheme}
          resolveNavHref={resolveNavHref}
        />
      )}

      {afterMainSlot}
    </div>
  );
}
