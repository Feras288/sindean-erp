"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Check,
  ChevronDown,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserCheck,
  UserCog,
} from "lucide-react";
import { useOptionalPlatform } from "@/context/PlatformContext";
import { cn } from "@/lib/cn";

export interface SindeanRoleOption {
  value: string;
  labelAr: string;
  shortLabelAr?: string;
  actorName?: string;
  descriptionAr?: string;
}

export interface SindeanRoleSwitcherConfig {
  value: string;
  options: SindeanRoleOption[];
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  testId?: string;
  ariaLabel?: string;
}

interface SindeanHeaderIdentityRoleProps {
  roleSwitcher?: SindeanRoleSwitcherConfig;
  viewerNameOverride?: string;
  viewerRoleLabelOverride?: string;
  onLogoutOverride?: () => Promise<void> | void;
  darkMode: boolean;
}

function getInitialChar(text: string): string {
  const cleaned = text
    .replace(/^(م\.|أ\.|د\.)\s*/u, "")
    .trim();
  return cleaned.charAt(0) || "س";
}

function deriveShortRoleLabel(option?: SindeanRoleOption): string {
  if (!option) return "مدير المصنع";
  if (option.shortLabelAr) return option.shortLabelAr;
  // Trim verbose parenthetical suffixes for a clean compact topbar pill
  const base = option.labelAr
    .replace(/^الدور:\s*/u, "")
    .split("—")[0]!
    .split("(")[0]!
    .trim();
  return base || option.labelAr;
}

export function SindeanHeaderIdentityRole({
  roleSwitcher,
  viewerNameOverride,
  viewerRoleLabelOverride,
  onLogoutOverride,
  darkMode,
}: SindeanHeaderIdentityRoleProps) {
  const platform = useOptionalPlatform();
  const [open, setOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const authUser = platform?.authUser ?? null;
  const prodRoleSwitchDisabled =
    process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH === "true" ||
    process.env.NEXT_PUBLIC_SINDEAN_ENFORCE_AUTH === "1" ||
    process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS === "true" ||
    process.env.NEXT_PUBLIC_SINDEAN_DISABLE_DEMO_TOOLS === "1" ||
    (process.env.NODE_ENV === "production" &&
      process.env.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE !== "true" &&
      process.env.NEXT_PUBLIC_SINDEAN_ALLOW_DEMO_MODE !== "1");
  const allowRolePreviewSwitcher =
    Boolean(roleSwitcher && roleSwitcher.options.length > 0) &&
    !prodRoleSwitchDisabled;

  const activeOption = useMemo(
    () =>
      roleSwitcher?.options.find((opt) => opt.value === roleSwitcher.value) ??
      roleSwitcher?.options[0],
    [roleSwitcher]
  );

  // Close on Escape or outside click
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const primaryPillLabel =
    prodRoleSwitchDisabled && authUser
      ? authUser.roleTitle.ar
      : roleSwitcher
        ? deriveShortRoleLabel(activeOption)
        : viewerRoleLabelOverride ??
          authUser?.roleTitle.ar ??
          "مدير المصنع";

  const displayName =
    authUser?.fullName ??
    activeOption?.actorName ??
    viewerNameOverride ??
    "حساب معاينة المنصة";

  const avatarChar = getInitialChar(displayName);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      if (onLogoutOverride) {
        await onLogoutOverride();
      } else if (platform?.logout) {
        await platform.logout();
      } else {
        await fetch("/api/auth/logout", { method: "POST" });
      }
      setOpen(false);
      if (prodRoleSwitchDisabled && typeof window !== "undefined") {
        window.location.assign("/login");
      }
    } catch {
      // Ignore offline/test logout failures
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Accessible native <select> mirror preserves screen-reader semantics & existing selectOptions test contracts */}
      {roleSwitcher && (
        <select
          aria-label={roleSwitcher.ariaLabel ?? "تبديل دور المستخدم"}
          data-testid={roleSwitcher.testId ?? "sindean-role-select"}
          value={roleSwitcher.value}
          disabled={roleSwitcher.disabled}
          onChange={(e) => roleSwitcher.onChange(e.target.value)}
          tabIndex={-1}
          className="sr-only"
        >
          {roleSwitcher.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.labelAr}
            </option>
          ))}
        </select>
      )}

      {/* Unified Compact Executive Identity & Role Trigger Pill */}
      <button
        type="button"
        data-testid="sindean-identity-role-trigger"
        disabled={roleSwitcher?.disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`الحساب والدور النشط: ${primaryPillLabel}`}
        title={`${displayName} — ${primaryPillLabel}`}
        className={cn(
          "inline-flex h-9 max-w-[168px] items-center gap-2 rounded-xl border px-2 text-right transition sm:max-w-[235px] sm:px-2.5 cursor-pointer disabled:opacity-60",
          open
            ? "border-[#B87A3D] bg-[#B87A3D]/12 text-[#171412] dark:border-[#D19A5E] dark:bg-[#B87A3D]/20 dark:text-white"
            : "border-[#E3D9CB] bg-[#FAF8F5] text-[#171412] hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
        )}
      >
        <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#171412] text-[11px] font-extrabold text-[#D19A5E] dark:bg-[#0E6B4E] dark:text-white">
          {avatarChar}
          <span
            aria-hidden="true"
            className={cn(
              "absolute -bottom-0.5 -left-0.5 h-2 w-2 rounded-full border border-white dark:border-[#221E1B]",
              authUser ? "bg-emerald-500" : "bg-[#B87A3D]"
            )}
          />
        </span>

        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-[11.5px] font-extrabold">
            {primaryPillLabel}
          </span>
          <span className="hidden truncate text-[9.5px] font-medium text-[#5C534B] sm:block dark:text-stone-400">
            {authUser ? authUser.fullName : (activeOption?.actorName ?? displayName)}
          </span>
        </span>

        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-[#5C534B] transition-transform dark:text-stone-400",
            open && "rotate-180"
          )}
        />
      </button>

      {/* Executive Identity + Role Switcher Popover */}
      {open && (
        <div
          role="menu"
          aria-label="قائمة الحساب وتبديل الدور"
          data-testid="sindean-identity-role-popover"
          className={cn(
            "fixed inset-x-3 top-[104px] z-50 w-auto overflow-hidden rounded-2xl border shadow-2xl sm:absolute sm:inset-x-auto sm:top-auto sm:left-0 sm:mt-2 sm:w-80 sm:max-w-[calc(100vw-24px)]",
            darkMode
              ? "border-[#352E28] bg-[#1A1613] text-stone-100"
              : "border-[#E3D9CB] bg-white text-[#171412]"
          )}
        >
          {/* Real Auth Session Card (/api/auth/me) */}
          <div
            className={cn(
              "border-b p-3.5",
              darkMode
                ? "border-[#2D2722] bg-[#14110E]"
                : "border-[#EAE2D6] bg-[#FAF8F5]"
            )}
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#B87A3D]/40 bg-[#171412] font-display text-sm font-bold text-[#D19A5E]">
                {avatarChar}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-extrabold">
                    {displayName}
                  </span>
                  {authUser ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300">
                      <UserCheck className="h-2.5 w-2.5" />
                      {authUser.isDemoSession ? "جلسة تجريبية" : "موثّق"}
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#B87A3D]/15 px-1.5 py-0.5 text-[9.5px] font-bold text-[#99612B] dark:text-[#E5B176]">
                      معاينة
                    </span>
                  )}
                </div>
                {authUser ? (
                  <>
                    <div
                      dir="ltr"
                      className="mt-0.5 truncate text-right font-mono text-[10.5px] text-[#5C534B] dark:text-stone-400"
                    >
                      {authUser.email}
                    </div>
                    <div className="mt-0.5 text-[10.5px] font-semibold text-[#0E6B4E] dark:text-emerald-400">
                      دور الجلسة: {authUser.roleTitle.ar}
                    </div>
                  </>
                ) : (
                  <p className="mt-0.5 text-[10.5px] leading-relaxed text-[#5C534B] dark:text-stone-400">
                    لم يتم تسجيل الدخول بحساب شخصي — يمكنك الدخول ببياناتك الرسمية من بوابة الدخول الموحّدة.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-1.5">
              {authUser ? (
                <>
                  <Link
                    href="/login"
                    onClick={() => setOpen(false)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#171412] transition hover:border-[#B87A3D] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
                  >
                    <UserCog className="h-3.5 w-3.5 text-[#B87A3D]" />
                    <span>تبديل الحساب</span>
                  </Link>
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>خروج</span>
                  </button>
                </>
              ) : (
                <Link
                  href="/login"
                  onClick={() => setOpen(false)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-[#0B573F]"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>تسجيل الدخول بحسابك</span>
                </Link>
              )}
            </div>
            {authUser && !authUser.isDemoSession ? (
              <Link
                href="/account/password"
                onClick={() => setOpen(false)}
                data-testid="identity-change-password-link"
                className="mt-1.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E3D9CB] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#171412] transition hover:border-[#0E6B4E] dark:border-[#352E28] dark:bg-[#221E1B] dark:text-stone-100"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#0E6B4E]" />
                <span>تغيير كلمة المرور</span>
              </Link>
            ) : null}
          </div>

          {/* Interactive Role Switcher List (strictly hidden in enforced production / non-demo mode) */}
          {allowRolePreviewSwitcher && roleSwitcher && (
            <div className="p-2">
              <div className="mb-1.5 flex items-center justify-between px-2 text-[10.5px] font-bold text-[#5C534B] dark:text-stone-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#0E6B4E] dark:text-emerald-400" />
                  تبديل صلاحيات العرض في الشاشة
                </span>
                <span dir="ltr" className="font-mono text-[9.5px]">
                  {roleSwitcher.options.length}
                </span>
              </div>

              <div className="sindean-surface-scroll max-h-60 space-y-1 overflow-y-auto">
                {roleSwitcher.options.map((opt) => {
                  const isActive = opt.value === roleSwitcher.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActive}
                      disabled={roleSwitcher.disabled}
                      onClick={() => {
                        roleSwitcher.onChange(opt.value);
                        setOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-right transition cursor-pointer",
                        isActive
                          ? "bg-[#0E6B4E] text-white shadow-xs"
                          : darkMode
                            ? "text-stone-200 hover:bg-[#26211D]"
                            : "text-[#171412] hover:bg-[#FAF8F5]"
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">
                          {deriveShortRoleLabel(opt)}
                        </div>
                        {(opt.actorName || opt.descriptionAr) && (
                          <div
                            className={cn(
                              "mt-0.5 truncate text-[10.5px]",
                              isActive
                                ? "text-emerald-100"
                                : "text-[#5C534B] dark:text-stone-400"
                            )}
                          >
                            {opt.actorName ?? opt.descriptionAr}
                          </div>
                        )}
                      </div>
                      {isActive && (
                        <Check className="h-4 w-4 shrink-0 text-[#F5D6B0]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
