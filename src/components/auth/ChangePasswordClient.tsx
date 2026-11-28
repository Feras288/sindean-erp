"use client";

import { KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import React, { useState } from "react";

interface ChangePasswordClientProps {
  fullName: string;
  mustChangePassword: boolean;
  destination: string;
  minLength: number;
}

interface ApiResult {
  ok: boolean;
  message?: string;
  errorsAr?: string[];
  retryAfterSeconds?: number;
  fieldErrors?: Record<string, string[]>;
}

export function ChangePasswordClient({
  fullName,
  mustChangePassword,
  destination,
  minLength,
}: ChangePasswordClientProps) {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors([]);
    setSuccess(null);

    if (newPassword !== confirmPassword) {
      setErrors(["تأكيد كلمة المرور الجديدة غير مطابق."]);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = (await res.json()) as ApiResult;
      if (!res.ok || !json.ok) {
        const list =
          json.errorsAr ??
          (json.fieldErrors ? Object.values(json.fieldErrors).flat() : null) ??
          [json.message ?? "تعذر تغيير كلمة المرور. حاول مرة أخرى."];
        setErrors(list.length > 0 ? list : ["تعذر تغيير كلمة المرور."]);
        return;
      }
      setSuccess(json.message ?? "تم تغيير كلمة المرور بنجاح.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      router.replace(destination);
      router.refresh();
    } catch {
      setErrors(["تعذر الاتصال بالخادم. تحقق من الشبكة ثم حاول مجدداً."]);
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-stone-sand bg-white px-4 py-3 text-sm text-oak-ink outline-none transition focus:border-bronze-500 focus:ring-2 focus:ring-bronze-500/20";

  return (
    <main className="min-h-screen bg-stone-alabaster px-4 py-10 text-oak-ink">
      <div className="mx-auto w-full max-w-[460px] space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-bronze-500/12 px-3 py-1 text-[11px] font-bold text-bronze-700">
            <KeyRound className="h-3 w-3" aria-hidden />
            أمان الحساب
          </div>
          <h1 className="font-display text-2xl font-bold text-oak-ink sm:text-3xl">
            تغيير كلمة المرور
          </h1>
          <p className="text-sm text-oak-muted">
            {fullName} — اختر كلمة مرور جديدة خاصة بك لا تقل عن{" "}
            <span className="font-mono" dir="ltr">
              {minLength}
            </span>{" "}
            أحرف وتحتوي على حروف وأرقام.
          </p>
        </div>

        {mustChangePassword ? (
          <div
            role="alert"
            data-testid="password-change-required-banner"
            className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950"
          >
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden />
            <p>
              حسابك يستخدم كلمة مرور مؤقتة أو صادرة من الإدارة. يجب تغييرها قبل متابعة
              استخدام المنصة، وسيتم إنهاء جميع الجلسات الأخرى لحسابك تلقائياً.
            </p>
          </div>
        ) : null}

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-stone-sand bg-white p-5 shadow-sm"
          noValidate
        >
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-oak-ink">كلمة المرور الحالية</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClass}
              data-testid="current-password-input"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-oak-ink">كلمة المرور الجديدة</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={minLength}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
              data-testid="new-password-input"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs font-bold text-oak-ink">تأكيد كلمة المرور الجديدة</span>
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={minLength}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
              data-testid="confirm-password-input"
            />
          </label>

          {errors.length > 0 ? (
            <ul
              role="alert"
              className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
              data-testid="password-change-errors"
            >
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          ) : null}
          {success ? (
            <p
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"
            >
              {success}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0E6B4E] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#0b5940] disabled:cursor-not-allowed disabled:opacity-60"
            data-testid="change-password-submit"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            حفظ كلمة المرور الجديدة
          </button>
        </form>
      </div>
    </main>
  );
}
