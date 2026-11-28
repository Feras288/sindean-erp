#!/usr/bin/env node
/**
 * SINDEAN P0-2 — Rotate published / seeded credentials (`pnpm auth:rotate-seeded`).
 *
 * Finds every account (`User` and Screen 18 `IamUser`) that still authenticates with the
 * published seed password (`Demo@1234`, or the value of SINDEAN_DEMO_PASSWORD) and, with
 * `--apply`:
 *   1. Replaces it with a unique 16-char CSPRNG one-time credential (scrypt-hashed only).
 *   2. Forces `mustChangePassword = true` so the user must pick a private password.
 *   3. Revokes every live session of the affected accounts.
 *   4. Appends `CREDENTIAL_ROTATED` to AuthAuditLog.
 *   5. Writes the one-time credentials to `.secrets/rotated-credentials-<timestamp>.txt`
 *      (gitignored). Credentials are NEVER printed to stdout.
 *
 * Usage:
 *   node scripts/rotate-seeded-credentials.mjs            # dry run (lists affected accounts)
 *   node scripts/rotate-seeded-credentials.mjs --apply    # rotate
 *   DATABASE_URL=... node scripts/rotate-seeded-credentials.mjs --apply
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");
const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

function parseEnvFile(filePath) {
  const map = {};
  if (!fs.existsSync(filePath)) return map;
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

if (!process.env.DATABASE_URL) {
  const env = parseEnvFile(path.join(ROOT, ".env"));
  if (env.DATABASE_URL) process.env.DATABASE_URL = env.DATABASE_URL;
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not configured (.env or environment).");
  process.exit(1);
}

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS, (err, key) =>
      err ? reject(err) : resolve(key)
    );
  });
}

async function verify(password, stored) {
  if (!stored) return false;
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const derived = await scrypt(password, salt);
  const expected = Buffer.from(hex, "hex");
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

async function hash(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${(await scrypt(password, salt)).toString("hex")}`;
}

function generateOneTimeCredential() {
  // 16 chars from an unambiguous alphabet + guaranteed digit (~80 bits of entropy).
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(32);
  let out = "";
  for (let i = 0; out.length < 15; i += 1) {
    const b = bytes[i];
    if (b < 248) out += alphabet[b % alphabet.length];
  }
  return `${out}${crypto.randomInt(2, 10)}`;
}

const knownPasswords = [...new Set(["Demo@1234", process.env.SINDEAN_DEMO_PASSWORD].filter(Boolean))];

const prisma = new PrismaClient();

async function main() {
  const [users, iamUsers] = await Promise.all([
    prisma.user.findMany(),
    prisma.iamUser.findMany(),
  ]);

  const affected = new Map(); // key -> { user?, iam? }
  const keyFor = (phone, email, fallback) => phone || email?.toLowerCase() || fallback;

  // Mirrors the legacy cross-resolution used by /api/auth/login.
  const legacyEmailToIamUserId = {
    "alrayyan@sindean.sa": "USR-CUST-001",
    "modern.doors@sindean.sa": "USR-DIST-001",
    "station@sindean.sa": "USR-SW-001",
  };

  for (const user of users) {
    for (const pw of knownPasswords) {
      if (await verify(pw, user.passwordHash)) {
        const mappedId = legacyEmailToIamUserId[user.email.toLowerCase()];
        const iam = iamUsers.find(
          (i) =>
            i.normalizedMobile === user.phone ||
            (i.email && i.email.toLowerCase() === user.email.toLowerCase()) ||
            (mappedId && i.userId === mappedId)
        );
        affected.set(keyFor(user.phone, user.email, user.id), { user, iam });
        break;
      }
    }
  }
  for (const iam of iamUsers) {
    if (!iam.tempPasswordHash) continue;
    for (const pw of knownPasswords) {
      if (await verify(pw, iam.tempPasswordHash)) {
        const key = keyFor(iam.normalizedMobile, iam.email, iam.userId);
        const existing = affected.get(key);
        affected.set(key, { user: existing?.user, iam });
        break;
      }
    }
  }

  console.log(`Accounts authenticating with a published seed password: ${affected.size}`);
  for (const { user, iam } of affected.values()) {
    console.log(`  - ${user?.email ?? iam?.email ?? iam?.userId} (${iam?.roleId ?? user?.role})`);
  }

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to rotate these credentials.");
    return;
  }
  if (affected.size === 0) return;

  const now = new Date();
  const lines = [
    "# SINDEAN one-time credentials — generated by scripts/rotate-seeded-credentials.mjs",
    `# Generated: ${now.toISOString()} — hand over securely, then DELETE this file.`,
    "# Every account below MUST choose a new private password at first sign-in.",
    "",
  ];

  for (const { user, iam } of affected.values()) {
    const oneTime = generateOneTimeCredential();
    const oneTimeHash = await hash(oneTime);
    await prisma.$transaction(async (tx) => {
      if (user) {
        await tx.user.update({
          where: { id: user.id },
          data: { passwordHash: oneTimeHash, failedLoginAttempts: 0, lockedUntil: null },
        });
      }
      if (iam) {
        await tx.iamUser.update({
          where: { id: iam.id },
          data: {
            tempPasswordHash: oneTimeHash,
            tempPasswordIssuedAt: now,
            mustChangePassword: true,
            lastPasswordResetAt: now,
          },
        });
        await tx.iamUserSession.updateMany({
          where: { userId: iam.userId, status: "active" },
          data: {
            status: "revoked",
            revokedAt: now,
            revokedBy: "SECURITY_ROTATION",
            revocationReasonAr: "تدوير إلزامي لكلمة مرور منشورة",
          },
        });
      }
      await tx.authAuditLog.create({
        data: {
          userId: user?.id ?? null,
          identifier: user?.email ?? iam?.email ?? iam?.userId ?? "unknown",
          eventType: "CREDENTIAL_ROTATED",
          ipAddress: "script",
        },
      });
    });
    const loginId = user?.email ?? iam?.email ?? iam?.normalizedMobile;
    lines.push(`${loginId}\t${oneTime}`);
  }

  const dir = path.join(ROOT, ".secrets");
  fs.mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const outFile = path.join(dir, `rotated-credentials-${stamp}.txt`);
  fs.writeFileSync(outFile, `${lines.join("\n")}\n`, { encoding: "utf8", mode: 0o600 });
  console.log(`\nRotated ${affected.size} account(s). One-time credentials written to: ${outFile}`);
}

main()
  .catch((err) => {
    console.error("Credential rotation failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
