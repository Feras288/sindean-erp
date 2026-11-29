import crypto from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto
    .scryptSync(plainPassword, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS)
    .toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(
  plainPassword: string,
  storedHash: string
): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(
    plainPassword,
    salt,
    SCRYPT_KEYLEN,
    SCRYPT_PARAMS
  );
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

/**
 * Constant-time dummy scrypt work to mitigate user-enumeration timing attacks.
 */
export function runDummyPasswordCheck(): void {
  crypto.scryptSync(
    "sindean-timing-guard",
    "00112233445566778899aabbccddeeff",
    SCRYPT_KEYLEN,
    SCRYPT_PARAMS
  );
}

// ---------------------------------------------------------------------------
// Non-blocking variants (P0-6): scrypt runs on the libuv threadpool so a burst of
// login attempts can never freeze the Node.js event loop for every other user.
// ---------------------------------------------------------------------------

function scryptAsync(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPasswordAsync(plainPassword: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(plainPassword, salt);
  return `${salt}:${derived.toString("hex")}`;
}

export async function verifyPasswordAsync(
  plainPassword: string,
  storedHash: string
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = await scryptAsync(plainPassword, salt);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export async function runDummyPasswordCheckAsync(): Promise<void> {
  await scryptAsync("sindean-timing-guard", "00112233445566778899aabbccddeeff");
}

export type IdentifierParseResult =
  | { type: "email"; normalized: string }
  | { type: "phone"; normalized: string }
  | null;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const KSA_LOCAL_MOBILE_REGEX = /^05\d{8}$/;
const KSA_INTL_MOBILE_REGEX = /^\+9665\d{8}$/;

/**
 * Validates and normalizes either an email address or a Saudi mobile number
 * in local (`05XXXXXXXX`) or international (`+9665XXXXXXXX`) format.
 */
export function normalizeLoginIdentifier(raw: string): IdentifierParseResult {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.includes("@")) {
    const lower = trimmed.toLowerCase();
    return EMAIL_REGEX.test(lower) ? { type: "email", normalized: lower } : null;
  }

  const compact = trimmed.replace(/[\s\-()]/g, "");
  if (KSA_LOCAL_MOBILE_REGEX.test(compact)) {
    return {
      type: "phone",
      normalized: `+966${compact.slice(1)}`,
    };
  }
  if (KSA_INTL_MOBILE_REGEX.test(compact)) {
    return {
      type: "phone",
      normalized: compact,
    };
  }

  return null;
}
