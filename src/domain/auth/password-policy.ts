/**
 * SINDEAN password policy for user-chosen passwords (P0-2).
 *
 * Temporary one-time credentials issued by Screen 18 are NOT subject to this policy;
 * they are forced through `mustChangePassword` into a compliant user-chosen password.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/**
 * Known-compromised / published credentials that must never be accepted
 * (compared case-insensitively). `Demo@1234` is committed in the repository.
 */
const DENYLIST = new Set(
  [
    "demo@1234",
    "demo@12345",
    "password",
    "password1",
    "password123",
    "p@ssw0rd",
    "12345678",
    "123456789",
    "1234567890",
    "qwerty123",
    "admin@1234",
    "sindean@1234",
    "sindean2026",
    "sindean@2026",
    "welcome@123",
  ].map((v) => v.toLowerCase())
);

export interface PasswordPolicyContext {
  /** Identifiers that must not appear inside the password (email local-part, mobile digits, name parts). */
  personalTokens?: Array<string | null | undefined>;
}

export interface PasswordPolicyResult {
  ok: boolean;
  errorsAr: string[];
}

export function isPublishedOrDenylistedPassword(password: string): boolean {
  return DENYLIST.has(password.trim().toLowerCase());
}

export function validateNewPassword(
  password: string,
  context: PasswordPolicyContext = {}
): PasswordPolicyResult {
  const errorsAr: string[] = [];
  const value = password ?? "";

  if (value.length < PASSWORD_MIN_LENGTH) {
    errorsAr.push(`يجب ألا تقل كلمة المرور عن ${PASSWORD_MIN_LENGTH} أحرف.`);
  }
  if (value.length > PASSWORD_MAX_LENGTH) {
    errorsAr.push(`يجب ألا تزيد كلمة المرور عن ${PASSWORD_MAX_LENGTH} حرفاً.`);
  }
  if (!/[A-Za-z؀-ۿ]/.test(value)) {
    errorsAr.push("يجب أن تحتوي كلمة المرور على حرف واحد على الأقل.");
  }
  if (!/\d/.test(value)) {
    errorsAr.push("يجب أن تحتوي كلمة المرور على رقم واحد على الأقل.");
  }
  if (/^(.)\1+$/.test(value)) {
    errorsAr.push("لا يُسمح بكلمة مرور مكونة من حرف واحد مكرر.");
  }
  if (isPublishedOrDenylistedPassword(value)) {
    errorsAr.push("كلمة المرور هذه منشورة أو شائعة الاستخدام ولا يمكن اعتمادها.");
  }

  const lower = value.toLowerCase();
  for (const raw of context.personalTokens ?? []) {
    const token = (raw ?? "").toLowerCase().split("@")[0]!.replace(/[^\p{L}\p{N}]/gu, "");
    if (token.length >= 4 && lower.includes(token)) {
      errorsAr.push("يجب ألا تحتوي كلمة المرور على بريدك الإلكتروني أو رقم جوالك أو اسمك.");
      break;
    }
  }

  return { ok: errorsAr.length === 0, errorsAr };
}
