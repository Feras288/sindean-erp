"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { SindeanLogo } from "@/components/brand/SindeanLogo";
import { useOptionalPlatform } from "@/context/PlatformContext";
import {
  SINDEAN_ROLES,
  SINDEAN_ROLES_LIST,
  type SindeanRoleKey,
} from "@/domain/auth/roles";
import type { Locale } from "@/domain/wpc/types";
import { cn } from "@/lib/cn";
import { ProgressiveDoorCanvas } from "./ProgressiveDoorCanvas";

const REMEMBERED_ID_KEY = "sindean_remembered_identifier_v1";

interface AuthenticatedHandoff {
  user: {
    id: string;
    email: string;
    fullName: string;
    organization: string | null;
    role: SindeanRoleKey;
    roleTitle: { ar: string; en: string };
    isDemoSession: boolean;
  };
  destination: {
    route: string;
    baseRoute?: string;
    screenCode: string;
    implemented: boolean;
    fallbackLiveRoute: string;
    fallbackLiveLabel: { ar: string; en: string };
  };
}

function detectIdentifierKind(value: string): "email" | "phone" | "unknown" {
  const trimmed = value.trim();
  if (!trimmed) return "unknown";
  if (trimmed.includes("@")) return "email";
  const compact = trimmed.replace(/[\s\-()]/g, "");
  if (/^(05|\+9665)\d*$/.test(compact)) return "phone";
  return "unknown";
}

function validateIdentifierClient(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
  }
  const compact = trimmed.replace(/[\s\-()]/g, "");
  return /^05\d{8}$/.test(compact) || /^\+9665\d{8}$/.test(compact);
}

export interface LoginExperienceClientProps {
  demoToolsDisabled?: boolean;
  nextPath?: string | null;
}

export function LoginExperienceClient({
  demoToolsDisabled = false,
  nextPath = null,
}: LoginExperienceClientProps) {
  const router = useRouter();
  const platform = useOptionalPlatform();
  const [fallbackLocale, setFallbackLocale] = useState<Locale>("ar");
  const locale = platform ? platform.locale : fallbackLocale;

  const [identifier, setIdentifier] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [remember, setRemember] = useState<boolean>(false);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [capsLockOn, setCapsLockOn] = useState<boolean>(false);

  const [identifierError, setIdentifierError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [demoLoading, setDemoLoading] = useState<boolean>(false);

  // Server-driven timestamp lockout countdown (never relies on fake decrement)
  const [lockedUntilMs, setLockedUntilMs] = useState<number | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);

  // Dialogs & Role Explorer
  const [forgotOpen, setForgotOpen] = useState<boolean>(false);
  const [selectedDemoRole, setSelectedDemoRole] =
    useState<SindeanRoleKey>("factory_manager");
  const [handoff, setHandoff] = useState<AuthenticatedHandoff | null>(null);

  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const forgotCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  // Hydrate remembered identifier safely (NEVER stores passwords)
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(REMEMBERED_ID_KEY);
      if (saved) {
        setIdentifier(saved);
        setRemember(true);
      }
    } catch {
      // Ignore storage access errors gracefully
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
    document.title =
      locale === "ar"
        ? "تسجيل الدخول | منصة سنديان SINDEAN"
        : "Sign In | SINDEAN Manufacturing Platform";
  }, [locale]);

  // Real wall-clock lockout countdown timer
  useEffect(() => {
    if (!lockedUntilMs) {
      setSecondsRemaining(0);
      return;
    }

    const tick = () => {
      const diffSec = Math.ceil((lockedUntilMs - Date.now()) / 1000);
      if (diffSec <= 0) {
        setLockedUntilMs(null);
        setSecondsRemaining(0);
        setFormError(null);
        setStatusNotice(
          locale === "ar"
            ? "انتهت مدة القفل المؤقت. يمكنك إعادة المحاولة الآن."
            : "Temporary lockout expired. You may try signing in again."
        );
      } else {
        setSecondsRemaining(diffSec);
      }
    };

    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs, locale]);

  // Accessible Escape-key handling for modals
  useEffect(() => {
    if (!forgotOpen && !handoff) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setForgotOpen(false);
        setHandoff(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [forgotOpen, handoff]);

  useEffect(() => {
    if (forgotOpen) {
      forgotCloseBtnRef.current?.focus();
    }
  }, [forgotOpen]);

  const isLocked = lockedUntilMs !== null && secondsRemaining > 0;
  const identifierKind = detectIdentifierKind(identifier);
  const selectedRoleDef = SINDEAN_ROLES[selectedDemoRole];

  const handleTogglePasswordVisibility = () => {
    const input = passwordInputRef.current;
    const start = input?.selectionStart ?? null;
    const end = input?.selectionEnd ?? null;
    setShowPassword((prev) => !prev);
    window.requestAnimationFrame(() => {
      if (input) {
        input.focus();
        if (start !== null && end !== null) {
          input.setSelectionRange(start, end);
        }
      }
    });
  };

  const handlePasswordKeyState = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") {
      setCapsLockOn(e.getModifierState("CapsLock"));
    }
  };

  const handleAuthSuccess = async (payload: AuthenticatedHandoff) => {
    if (platform) {
      await platform.refreshAuth();
    }
    if (payload.destination.implemented) {
      const target =
        !payload.user.isDemoSession && nextPath && nextPath.startsWith("/")
          ? nextPath
          : payload.destination.route;
      router.push(target);
    } else {
      setHandoff(payload);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isLocked) return;

    setFormError(null);
    setStatusNotice(null);

    let hasError = false;
    if (!identifier.trim()) {
      setIdentifierError(
        locale === "ar"
          ? "يرجى إدخال رقم الجوال السعودي أو البريد الإلكتروني."
          : "Please enter your Saudi mobile number or email address."
      );
      hasError = true;
    } else if (!validateIdentifierClient(identifier)) {
      setIdentifierError(
        locale === "ar"
          ? "صيغة غير صالحة — أدخل بريداً إلكترونياً صحيحاً أو جوالاً سعودياً (05XXXXXXXX أو +9665XXXXXXXX)."
          : "Invalid format — enter a valid email or Saudi mobile (05XXXXXXXX / +9665XXXXXXXX)."
      );
      hasError = true;
    } else {
      setIdentifierError(null);
    }

    if (!password) {
      setPasswordError(
        locale === "ar"
          ? "يرجى إدخال كلمة المرور."
          : "Please enter your password."
      );
      hasError = true;
    } else {
      setPasswordError(null);
    }

    if (hasError) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
          remember,
        }),
      });
      const data = await res.json();

      if (res.status === 429 && data.lockedUntil) {
        const untilMs = new Date(data.lockedUntil).getTime();
        setLockedUntilMs(untilMs);
        setFormError(
          data.message ||
            (locale === "ar"
              ? "تم قفل تسجيل الدخول مؤقتاً لمدة 30 ثانية."
              : "Login temporarily locked for 30 seconds.")
        );
        return;
      }

      if (!res.ok || !data.ok) {
        setFormError(
          data.message ||
            (locale === "ar"
              ? "بيانات تسجيل الدخول غير صحيحة. يرجى المحاولة مرة أخرى."
              : "Invalid login credentials. Please try again.")
        );
        return;
      }

      // Persist ONLY the login identifier if Remember Me is checked
      try {
        if (remember) {
          window.localStorage.setItem(REMEMBERED_ID_KEY, identifier.trim());
        } else {
          window.localStorage.removeItem(REMEMBERED_ID_KEY);
        }
      } catch {
        // Ignore storage restrictions
      }

      setPassword("");
      await handleAuthSuccess({
        user: data.user,
        destination: data.destination,
      });
    } catch {
      setFormError(
        locale === "ar"
          ? "تعذر الاتصال بخدمة المصادقة. يرجى المحاولة مرة أخرى."
          : "Unable to reach authentication service. Please retry."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoRoleLogin = async () => {
    if (demoLoading) return;
    setFormError(null);
    setDemoLoading(true);
    try {
      const res = await fetch("/api/auth/demo-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: selectedDemoRole }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFormError(
          locale === "ar"
            ? "تعذر تفعيل جلسة استكشاف الدور حالياً."
            : "Unable to start demo role preview session."
        );
        return;
      }

      await handleAuthSuccess({
        user: data.user,
        destination: data.destination,
      });
    } finally {
      setDemoLoading(false);
    }
  };

  const BackArrow = locale === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-stone-alabaster text-oak-ink"
    >
      {/* Compact Branded Top Bar for Mobile (< lg) prioritizing Login Form */}
      <div className="lg:hidden bg-[#14110F] text-stone-alabaster border-b border-white/10 px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <Link href="/">
            <SindeanLogo variant="light" />
          </Link>
          <button
            type="button"
            onClick={() => {
              if (platform) platform.toggleLocale();
              else setFallbackLocale((p) => (p === "ar" ? "en" : "ar"));
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Globe className="h-3.5 w-3.5 text-bronze-400" />
            <span>{locale === "ar" ? "EN" : "عربي"}</span>
          </button>
        </div>
        <p className="mt-3 text-xs font-semibold text-bronze-400">
          {locale === "ar"
            ? "كل باب، من الطلب إلى التسليم — مصنع سنديان الرياض"
            : "Every Door, From Order to Delivery — SINDEAN Riyadh"}
        </p>
      </div>

      {/* Main Split-Screen Enterprise Grid */}
      <div className="grid min-h-[calc(100vh-0px)] grid-cols-1 lg:grid-cols-12">
        {/* Zone 1: Progressive Architectural Door Visual Stage (Hidden on small mobile, visible >= lg) */}
        <div className="hidden lg:block lg:col-span-5 xl:col-span-6">
          <ProgressiveDoorCanvas locale={locale} />
        </div>

        {/* Zone 2: Calm Production Authentication Workspace */}
        <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between px-4 py-6 sm:px-8 sm:py-8 lg:px-12">
          {/* Desktop Top Utility Row */}
          <div className="hidden lg:flex items-center justify-between gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-oak-muted hover:text-oak-ink transition-colors"
            >
              <BackArrow className="h-4 w-4" />
              <span>
                {locale === "ar" ? "العودة إلى المتجر الرئيسي" : "Back to Storefront"}
              </span>
            </Link>

            <button
              type="button"
              onClick={() => {
                if (platform) platform.toggleLocale();
                else setFallbackLocale((p) => (p === "ar" ? "en" : "ar"));
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-sand bg-white px-3 py-1.5 text-xs font-semibold text-oak-ink hover:border-bronze-500 transition-colors cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-bronze-600" />
              <span>{locale === "ar" ? "EN" : "عربي"}</span>
            </button>
          </div>

          {/* Centered Form Column */}
          <div className="mx-auto my-auto w-full max-w-[460px] py-4 space-y-6">
            {/* Greeting */}
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-bronze-500/12 px-3 py-1 text-[11px] font-bold text-bronze-700">
                <Lock className="h-3 w-3" />
                <span>
                  {locale === "ar"
                    ? "بوابة الوصول الموحّدة — مصنع سنديان"
                    : "Unified Plant Access Portal"}
                </span>
              </div>
              <h1 className="font-display text-2xl font-bold text-oak-ink sm:text-3xl">
                {locale === "ar" ? "مرحباً بعودتك" : "Welcome Back"}
              </h1>
              <p className="text-sm text-oak-muted">
                {locale === "ar"
                  ? "سجّل الدخول للوصول إلى مساحة عملك في سنديان."
                  : "Sign in to access your SINDEAN operational workspace."}
              </p>
            </div>

            {/* Lockout Countdown Alert (Server-Enforced Timestamp) */}
            {isLocked && (
              <div
                role="alert"
                data-testid="login-lockout-banner"
                className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
              >
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="space-y-1">
                  <div className="font-bold">
                    {locale === "ar"
                      ? "تم قفل محاولات الدخول مؤقتاً لحماية الحساب"
                      : "Login temporarily locked for security"}
                  </div>
                  <p>
                    {locale === "ar"
                      ? "يرجى الانتظار قبل إعادة المحاولة خلال:"
                      : "Please wait before retrying in:"}{" "}
                    <strong
                      data-testid="lockout-countdown-seconds"
                      className="font-mono text-sm text-amber-900"
                    >
                      {secondsRemaining}{" "}
                      {locale === "ar" ? "ثانية" : "sec"}
                    </strong>
                  </p>
                </div>
              </div>
            )}

            {/* Status / Re-enable Notice */}
            {statusNotice && !isLocked && (
              <div
                role="status"
                className="flex items-center gap-2.5 rounded-2xl border border-emerald-industrial/25 bg-emerald-industrial/10 px-4 py-3 text-xs font-semibold text-emerald-industrial"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{statusNotice}</span>
              </div>
            )}

            {/* Generic Error Alert (Never leaks whether account exists) */}
            {formError && !isLocked && (
              <div
                role="alert"
                data-testid="login-error-alert"
                className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Main Production Authentication Form */}
            <form
              onSubmit={handleSubmit}
              noValidate
              data-testid="platform-login-form"
              className="rounded-3xl border border-stone-sand bg-white p-6 shadow-xs space-y-4"
            >
              {/* Identifier Field */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="login-identifier"
                    className="text-xs font-bold text-oak-ink"
                  >
                    {locale === "ar"
                      ? "رقم الجوال أو البريد الإلكتروني"
                      : "Saudi Mobile or Email Address"}
                  </label>
                  {identifierKind !== "unknown" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-stone-warm px-2 py-0.5 text-[10px] font-semibold text-oak-muted">
                      {identifierKind === "email" ? (
                        <>
                          <Mail className="h-3 w-3 text-bronze-600" />
                          <span>{locale === "ar" ? "بريد إلكتروني" : "Email"}</span>
                        </>
                      ) : (
                        <>
                          <Phone className="h-3 w-3 text-emerald-industrial" />
                          <span>{locale === "ar" ? "جوال سعودي" : "KSA Mobile"}</span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                <input
                  id="login-identifier"
                  data-testid="login-identifier-input"
                  type="text"
                  dir="ltr"
                  autoComplete="username"
                  disabled={submitting || isLocked}
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (identifierError) setIdentifierError(null);
                  }}
                  aria-invalid={Boolean(identifierError)}
                  aria-describedby={
                    identifierError ? "login-identifier-error" : "login-identifier-hint"
                  }
                  placeholder="05XXXXXXXX  |  name@sindean.sa"
                  className={cn(
                    "w-full rounded-xl border bg-stone-alabaster/60 px-3.5 py-3 font-mono text-sm text-oak-ink transition-colors focus:bg-white focus:outline-none focus:ring-2",
                    identifierError
                      ? "border-red-400 focus:border-red-500 focus:ring-red-200"
                      : "border-stone-sand focus:border-bronze-500 focus:ring-bronze-500/20"
                  )}
                />
                {identifierError ? (
                  <p
                    id="login-identifier-error"
                    data-testid="login-identifier-error"
                    className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{identifierError}</span>
                  </p>
                ) : (
                  <p
                    id="login-identifier-hint"
                    className="mt-1 text-[11px] text-oak-muted"
                  >
                    {locale === "ar"
                      ? "يدعم البريد الإلكتروني أو الجوال السعودي (05XXXXXXXX / +9665XXXXXXXX)."
                      : "Accepts work email or Saudi mobile (05XXXXXXXX or +9665XXXXXXXX)."}
                  </p>
                )}
              </div>

              {/* Password Field */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="text-xs font-bold text-oak-ink"
                  >
                    {locale === "ar" ? "كلمة المرور" : "Password"}
                  </label>
                  {capsLockOn && (
                    <span
                      data-testid="capslock-indicator"
                      className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                    >
                      {locale === "ar"
                        ? "مفتاح Caps Lock مفعّل"
                        : "Caps Lock is ON"}
                    </span>
                  )}
                </div>

                <div className="relative" dir="ltr">
                  <input
                    ref={passwordInputRef}
                    id="login-password"
                    data-testid="login-password-input"
                    type={showPassword ? "text" : "password"}
                    dir="ltr"
                    autoComplete="current-password"
                    disabled={submitting || isLocked}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    onKeyUp={handlePasswordKeyState}
                    onKeyDown={handlePasswordKeyState}
                    aria-invalid={Boolean(passwordError)}
                    aria-describedby={
                      passwordError ? "login-password-error" : undefined
                    }
                    placeholder="••••••••"
                    className={cn(
                      "w-full rounded-xl border bg-stone-alabaster/60 py-3 pl-3.5 pr-11 font-mono text-sm text-oak-ink transition-colors focus:bg-white focus:outline-none focus:ring-2",
                      passwordError
                        ? "border-red-400 focus:border-red-500 focus:ring-red-200"
                        : "border-stone-sand focus:border-bronze-500 focus:ring-bronze-500/20"
                    )}
                  />
                  <button
                    type="button"
                    data-testid="toggle-password-visibility"
                    onClick={handleTogglePasswordVisibility}
                    aria-label={
                      showPassword
                        ? locale === "ar"
                          ? "إخفاء الرمز"
                          : "Hide password"
                        : locale === "ar"
                          ? "إظهار الرمز"
                          : "Show password"
                    }
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-oak-muted hover:bg-stone-warm hover:text-oak-ink cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {passwordError && (
                  <p
                    id="login-password-error"
                    data-testid="login-password-error"
                    className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-red-600"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{passwordError}</span>
                  </p>
                )}
              </div>

              {/* Remember Me + Forgot Password Row */}
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-oak-ink cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="remember-me-checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 rounded accent-oak-ink cursor-pointer"
                  />
                  <span>{locale === "ar" ? "تذكرني" : "Remember me"}</span>
                </label>

                <button
                  type="button"
                  data-testid="forgot-password-trigger"
                  onClick={() => setForgotOpen(true)}
                  className="text-xs font-semibold text-bronze-700 hover:text-oak-ink hover:underline cursor-pointer"
                >
                  {locale === "ar" ? "نسيت كلمة المرور؟" : "Forgot password?"}
                </button>
              </div>

              {/* Primary Submit Button */}
              <button
                type="submit"
                disabled={submitting || isLocked}
                data-testid="login-submit-button"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-oak-ink py-3.5 text-sm font-bold text-white shadow-sm hover:bg-bronze-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bronze-500 focus-visible:ring-offset-2 disabled:opacity-55 transition-all cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {locale === "ar"
                        ? "جاري التحقق من بيانات الحساب..."
                        : "Verifying credentials..."}
                    </span>
                  </>
                ) : (
                  <>
                    <KeyRound className="h-4 w-4 text-bronze-400" />
                    <span>{locale === "ar" ? "تسجيل الدخول" : "Sign In"}</span>
                  </>
                )}
              </button>

              {/* No Self-Signup Policy Note */}
              <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-oak-muted">
                <Info className="h-3.5 w-3.5 text-bronze-600 shrink-0" />
                <span>
                  {locale === "ar"
                    ? "الحسابات يُنشئها مدير المصنع."
                    : "Accounts are provisioned exclusively by the Factory Manager."}
                </span>
              </div>
            </form>

            {/* Stakeholder Quick Role Explorer (Strictly hidden in production when demo tools are disabled) */}
            {!demoToolsDisabled && (
            <div
              data-testid="demo-role-explorer"
              className="rounded-3xl border border-stone-sand bg-stone-warm/60 p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-oak-ink">
                  <Sparkles className="h-4 w-4 text-bronze-600" />
                  <span>
                    {locale === "ar"
                      ? "استكشف المنصة — دخول تجريبي كـ"
                      : "Explore Platform — Role Preview"}
                  </span>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-oak-muted border border-stone-sand">
                  {locale === "ar" ? "وضع عرض للأدوار (7 أدوار)" : "7-Role Preview"}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="demo-role-select" className="sr-only">
                    {locale === "ar" ? "اختر الدور الوظيفي" : "Select role"}
                  </label>
                  <select
                    id="demo-role-select"
                    data-testid="demo-role-select"
                    value={selectedDemoRole}
                    onChange={(e) =>
                      setSelectedDemoRole(e.target.value as SindeanRoleKey)
                    }
                    className="w-full rounded-xl border border-stone-sand bg-white px-3.5 py-2.5 text-xs font-bold text-oak-ink focus:border-bronze-500 focus:outline-none"
                  >
                    {SINDEAN_ROLES_LIST.map((role) => (
                      <option key={role.key} value={role.key}>
                        {role.title[locale]} — {role.demoUserName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Selected Role Detail Card */}
              <div className="rounded-2xl border border-stone-sand/80 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-oak-ink">
                    {selectedRoleDef.title[locale]}
                  </span>
                  <span
                    dir="ltr"
                    className="rounded-lg bg-stone-warm px-2 py-0.5 font-mono text-[10px] font-bold text-bronze-700"
                  >
                    {selectedRoleDef.targetRoute}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-oak-muted">
                  {selectedRoleDef.description[locale]}
                </p>
                <div
                  dir="ltr"
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-sand/60 pt-2 font-mono text-[10px] text-oak-muted"
                >
                  <span>{selectedRoleDef.demoEmail}</span>
                  <span>{selectedRoleDef.demoPhoneLocal} • Demo@1234</span>
                </div>
              </div>

              <button
                type="button"
                disabled={demoLoading}
                data-testid="demo-role-login-btn"
                onClick={handleDemoRoleLogin}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-oak-ink bg-white py-2.5 text-xs font-bold text-oak-ink hover:bg-oak-ink hover:text-white disabled:opacity-55 transition-colors cursor-pointer"
              >
                {demoLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5 text-bronze-600" />
                )}
                <span>
                  {locale === "ar"
                    ? `الدخول بهذا الدور (${selectedRoleDef.title.ar})`
                    : `Preview as ${selectedRoleDef.title.en}`}
                </span>
              </button>
            </div>
            )}
          </div>

          {/* Subtle Footer Compliance Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-sand/70 pt-4 text-[11px] text-oak-muted">
            <span>
              {locale === "ar"
                ? "© 2026 مصنع سنديان لأبواب WPC — الرياض"
                : "© 2026 SINDEAN WPC Doors Factory — Riyadh"}
            </span>
            <span className="font-mono text-[10px]">
              PostgreSQL RBAC • HMAC Session
            </span>
          </div>
        </div>
      </div>

      {/* Forgot Password Dialog (Accessible, Zero Fake Email Dispatch) */}
      {forgotOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="forgot-dialog-title"
          data-testid="forgot-password-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setForgotOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-stone-sand bg-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-bronze-500/15 text-bronze-700">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h2
                  id="forgot-dialog-title"
                  className="font-display text-lg font-bold text-oak-ink"
                >
                  {locale === "ar"
                    ? "إعادة تعيين كلمة المرور"
                    : "Reset Account Password"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                aria-label={locale === "ar" ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-oak-muted hover:bg-stone-warm cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-oak-muted">
              {locale === "ar"
                ? "تواصل مع مدير المصنع لإعادة تعيين كلمة المرور الخاصة بحسابك."
                : "Please contact the Factory Manager to reset the password for your SINDEAN account."}
            </p>

            <div className="pt-2">
              <button
                ref={forgotCloseBtnRef}
                type="button"
                data-testid="forgot-password-confirm"
                onClick={() => setForgotOpen(false)}
                className="w-full rounded-xl bg-oak-ink py-3 text-xs font-bold text-white hover:bg-bronze-600 transition-colors cursor-pointer"
              >
                {locale === "ar" ? "فهمت" : "Understood"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Authenticated Workspace Handoff Modal (Handles Upcoming Unbuilt Screens Gracefully) */}
      {handoff && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="handoff-dialog-title"
          data-testid="auth-handoff-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setHandoff(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-stone-sand bg-white p-6 sm:p-7 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-industrial/15 text-emerald-industrial">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <span className="font-mono text-[10px] font-bold text-emerald-industrial uppercase">
                    {handoff.user.isDemoSession
                      ? locale === "ar"
                        ? "جلسة استكشاف دور نشطة"
                        : "ACTIVE ROLE PREVIEW SESSION"
                      : locale === "ar"
                        ? "تم توثيق الجلسة في PostgreSQL"
                        : "AUTHENTICATED SESSION ACTIVE"}
                  </span>
                  <h2
                    id="handoff-dialog-title"
                    className="font-display text-lg font-bold text-oak-ink"
                  >
                    {locale === "ar"
                      ? `مرحباً، ${handoff.user.fullName}`
                      : `Welcome, ${handoff.user.fullName}`}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHandoff(null)}
                aria-label={locale === "ar" ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-oak-muted hover:bg-stone-warm cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-stone-sand bg-stone-alabaster p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-oak-muted">
                  {locale === "ar" ? "الدور الوظيفي:" : "Assigned Role:"}
                </span>
                <span
                  data-testid="handoff-role-title"
                  className="rounded-full bg-oak-ink px-2.5 py-0.5 font-bold text-white"
                >
                  {handoff.user.roleTitle[locale]}
                </span>
              </div>
              {handoff.user.organization && (
                <div className="flex items-center justify-between">
                  <span className="text-oak-muted">
                    {locale === "ar" ? "الجهة:" : "Organization:"}
                  </span>
                  <span className="font-semibold text-oak-ink">
                    {handoff.user.organization}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-stone-sand pt-2">
                <span className="text-oak-muted">
                  {locale === "ar" ? "الشاشة المخصصة للدور:" : "Target Workspace:"}
                </span>
                <span
                  dir="ltr"
                  data-testid="handoff-target-route"
                  className="font-mono font-bold text-bronze-700"
                >
                  {handoff.destination.screenCode} ({handoff.destination.baseRoute ?? handoff.destination.route})
                </span>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-oak-muted">
              {locale === "ar"
                ? "تم تسجيل دخولك وحفظ جلستك بنجاح. الشاشة المخصصة لهذا الدور مجدولة ضمن مراحل التنفيذ القادمة؛ يمكنك الانتقال مباشرةً إلى الوحدات الإنتاجية الجاهزة حالياً:"
                : "Your session is active. This role's dedicated workspace is scheduled in the upcoming build phase; jump directly into any live production module below:"}
            </p>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <Link
                href={handoff.destination.fallbackLiveRoute}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-oak-ink px-4 py-3 text-xs font-bold text-white hover:bg-bronze-600 transition-colors"
              >
                <span>{handoff.destination.fallbackLiveLabel[locale]}</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-stone-sand bg-stone-alabaster px-4 py-3 text-xs font-bold text-oak-ink hover:border-bronze-500 transition-colors"
              >
                <span>
                  {locale === "ar" ? "الانتقال للرئيسية" : "Go to Storefront"}
                </span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
