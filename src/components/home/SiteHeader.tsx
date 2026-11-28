"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Building2,
  ClipboardList,
  Globe,
  Home,
  LogIn,
  Menu,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { UI_COPY } from "@/data/i18n";
import type { CustomerMode, Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";

interface SiteHeaderProps {
  locale: Locale;
  onToggleLocale: () => void;
  mode: CustomerMode;
  onChangeMode: (mode: CustomerMode) => void;
  cartDoorCount: number;
  cartDiscountPct: number;
  onOpenCart: () => void;
  onJumpToRfq: () => void;
}

export function SiteHeader({
  locale,
  onToggleLocale,
  mode,
  onChangeMode,
  cartDoorCount,
  cartDiscountPct,
  onOpenCart,
  onJumpToRfq,
}: SiteHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname() ?? "/";
  const platform = useOptionalPlatform();
  const authUser = platform?.authUser ?? null;
  const t = UI_COPY[locale];

  const isHome = pathname === "/";
  const isCatalog = pathname === "/catalog" || pathname.startsWith("/products/");
  const isConfigurator = pathname.startsWith("/configurator");
  const isTrack = pathname === "/track" || pathname.startsWith("/admin/mes");

  const navItems = [
    {
      href: "/catalog",
      label: locale === "ar" ? "الكتالوج المتقدم" : "Catalog",
      active: isCatalog,
    },
    {
      href: "/configurator",
      label: locale === "ar" ? "معالج التصميم CPQ" : "Door Configurator",
      active: isConfigurator,
    },
    {
      href: isHome ? "#pricing-studio" : "/#pricing-studio",
      label: t.nav.pricing,
      active: false,
    },
    {
      href: isHome ? "#wpc-engineering" : "/#wpc-engineering",
      label: t.nav.engineering,
      active: false,
    },
    {
      href: "/track",
      label: locale === "ar" ? "تتبع التصنيع MES" : "MES Tracking",
      active: isTrack,
    },
    {
      href: isHome ? "#factory" : "/#factory",
      label: t.nav.factory,
      active: false,
    },
  ];

  return (
    <header className="sticky top-0 z-40 w-full">
      {/* Top Saudi Factory Utility Bar */}
      <div className="bg-oak-ink text-stone-alabaster border-b border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-2 text-xs sm:flex-row sm:px-6 lg:px-8">
          <div className="flex min-w-0 max-w-full items-center gap-2 text-stone-sand/90">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-bright" />
            <span className="truncate text-[11px] sm:text-xs">
              {t.announcement}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label={
                locale === "ar" ? "تبديل وضع التسعير" : "Switch customer mode"
              }
              className="inline-flex rounded-full bg-white/10 p-0.5 border border-white/10"
            >
              <button
                type="button"
                onClick={() => onChangeMode("b2c")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer",
                  mode === "b2c"
                    ? "bg-bronze-500 text-white shadow-sm"
                    : "text-stone-sand/80 hover:text-white"
                )}
                aria-pressed={mode === "b2c"}
              >
                <Home className="h-3 w-3" />
                <span>{t.modeB2c}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeMode("b2b")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-all cursor-pointer",
                  mode === "b2b"
                    ? "bg-emerald-industrial text-white shadow-sm"
                    : "text-stone-sand/80 hover:text-white"
                )}
                aria-pressed={mode === "b2b"}
              >
                <Building2 className="h-3 w-3" />
                <span>{t.modeB2b}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Sticky Architectural Header */}
      <div className="bg-stone-alabaster/95 backdrop-blur-md border-b border-stone-sand/80 shadow-xs">
        <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-2 sm:gap-4 px-3.5 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-bronze-500 rounded-lg"
            aria-label="SINDEAN Home"
          >
            <SindeanLogo variant="dark" />
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label={locale === "ar" ? "التنقل الرئيسي" : "Main navigation"}
            className="hidden xl:flex items-center gap-6 shrink-0"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "whitespace-nowrap text-sm font-medium transition-colors relative py-1 after:absolute after:bottom-0 after:inset-x-0 after:h-0.5 after:bg-bronze-500 after:transition-transform",
                  item.active
                    ? "text-oak-ink font-bold after:scale-x-100"
                    : "text-oak-muted hover:text-oak-ink after:scale-x-0 hover:after:scale-x-100"
                )}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Header Actions */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={onToggleLocale}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3 py-2 text-xs font-semibold text-oak-ink hover:border-bronze-500 transition-colors cursor-pointer"
              aria-label={
                locale === "ar" ? "Switch to English" : "التحويل إلى العربية"
              }
            >
              <Globe className="h-3.5 w-3.5 text-bronze-600" />
              <span>{locale === "ar" ? "EN" : "عربي"}</span>
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              data-testid="open-quote-cart"
              className="relative inline-flex items-center gap-2 rounded-xl border border-stone-sand bg-white px-3 py-2 text-xs font-semibold text-oak-ink hover:border-bronze-500 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardList className="h-4 w-4 text-bronze-600" />
              <span className="hidden sm:inline">{t.quoteCart}</span>
              <span
                data-testid="cart-door-count"
                className={cn(
                  "inline-flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold",
                  cartDoorCount > 0
                    ? "bg-oak-ink text-stone-alabaster"
                    : "bg-stone-warm text-oak-muted"
                )}
              >
                {cartDoorCount}
              </span>
              {cartDiscountPct > 0 && (
                <span className="hidden md:inline-flex rounded-full bg-emerald-industrial/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-industrial">
                  -{cartDiscountPct}%
                </span>
              )}
            </button>

            <Link
              href="/login"
              data-testid="header-login-link"
              className="hidden md:inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-sand bg-white px-3 py-2 text-xs font-semibold text-oak-ink hover:border-bronze-500 transition-colors"
            >
              {authUser ? (
                <>
                  <UserCheck className="h-3.5 w-3.5 text-emerald-industrial" />
                  <span className="max-w-28 truncate">
                    {authUser.roleTitle[locale]}
                  </span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5 text-bronze-600" />
                  <span>{locale === "ar" ? "دخول" : "Sign In"}</span>
                </>
              )}
            </Link>

            <button
              type="button"
              onClick={onJumpToRfq}
              className="hidden sm:inline-flex items-center justify-center whitespace-nowrap rounded-xl bg-oak-ink px-4 py-2.5 text-xs font-semibold text-stone-alabaster hover:bg-bronze-600 transition-colors shadow-sm cursor-pointer"
            >
              {t.requestQuote}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex xl:hidden items-center justify-center rounded-xl border border-stone-sand bg-white p-2 text-oak-ink"
              aria-label={locale === "ar" ? "فتح القائمة" : "Toggle menu"}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / Compact Desktop Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="xl:hidden border-t border-stone-sand bg-stone-alabaster px-4 py-4 space-y-2">
            <Link
              href="/"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                "block rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-stone-warm",
                isHome ? "bg-stone-warm font-bold text-oak-ink" : "text-oak-ink"
              )}
            >
              {locale === "ar" ? "الصفحة الرئيسية" : "Home"}
            </Link>
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  "block rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-stone-warm",
                  item.active
                    ? "bg-stone-warm font-bold text-oak-ink"
                    : "text-oak-ink"
                )}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/login"
              onClick={() => setMobileMenuOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-bronze-700 hover:bg-stone-warm"
            >
              {authUser
                ? `${authUser.fullName} (${authUser.roleTitle[locale]})`
                : locale === "ar"
                  ? "تسجيل الدخول للمنصة"
                  : "Sign In to SINDEAN"}
            </Link>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onJumpToRfq();
              }}
              className="w-full mt-2 rounded-xl bg-oak-ink px-4 py-3 text-sm font-semibold text-stone-alabaster"
            >
              {t.requestQuote}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
