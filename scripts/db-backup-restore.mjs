#!/usr/bin/env node
/**
 * SINDEAN Automated PostgreSQL Backup & Clean-Restore Verification Tool
 *
 * Commands:
 *   node scripts/db-backup-restore.mjs backup [--verify-restore] [--retain=14]
 *   node scripts/db-backup-restore.mjs restore <dumpFilePath> <targetDbName>
 *
 * Features:
 * - Creates compressed custom-format PostgreSQL dumps via `pg_dump --format=custom`
 * - Writes SHA-256 integrity sidecar (`.sha256`) alongside every dump
 * - Rotates older dumps according to `--retain=<N>` (default 14 daily backups)
 * - `--verify-restore` restores the dump into a brand-new empty DB (`sindean_erp_restore_verify`),
 *   verifies `_prisma_migrations` + canonical `ORD-2026-0042` financials (2,602,450 / 1,000,000 / 500,000)
 *   + 12 doors / 7 ready + 0 delivered doors in 'ready', then drops the temporary DB!
 */

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const ENV_PATH = path.join(ROOT, ".env");
const BACKUP_DIR = path.join(ROOT, "backups");
const CONTAINER = process.env.SINDEAN_PG_CONTAINER || "sindean_erp_pg";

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

function runPsql(user, db, sql) {
  const res = spawnSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", user, "-d", db, "-v", "ON_ERROR_STOP=1", "-tA"],
    { input: sql, encoding: "utf8" }
  );
  if (res.status !== 0) {
    throw new Error(`psql (${db}) failed: ${res.stderr || res.stdout}`);
  }
  return (res.stdout || "").trim();
}

function restoreDumpToDb(user, dumpPath, targetDb) {
  if (!fs.existsSync(dumpPath)) {
    throw new Error(`Dump file not found: ${dumpPath}`);
  }
  const dumpBuffer = fs.readFileSync(dumpPath);

  runPsql(
    user,
    "postgres",
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${targetDb}' AND pid <> pg_backend_pid();`
  );
  runPsql(user, "postgres", `DROP DATABASE IF EXISTS "${targetDb}";`);
  runPsql(user, "postgres", `CREATE DATABASE "${targetDb}" OWNER "${user}";`);

  const res = spawnSync(
    "docker",
    [
      "exec",
      "-i",
      CONTAINER,
      "pg_restore",
      "-U",
      user,
      "-d",
      targetDb,
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
    ],
    { input: dumpBuffer }
  );
  if (res.status !== 0) {
    throw new Error(
      `pg_restore failed (${res.status}): ${res.stderr?.toString("utf8") || ""}`
    );
  }
}

function verifyRestoredDatabase(user, targetDb) {
  const migrationsCount = Number(
    runPsql(
      user,
      targetDb,
      `SELECT COUNT(*) FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL AND "rolled_back_at" IS NULL;`
    )
  );
  const finOrder = runPsql(
    user,
    targetDb,
    `SELECT "approvedTotalHalala" || '|' || "vatRateBps" FROM "FinanceOrderAccount" WHERE "orderCode" = 'ORD-2026-0042';`
  );
  const confirmedHalala = Number(
    runPsql(
      user,
      targetDb,
      `SELECT COALESCE(SUM("amountMinor"), 0) FROM "FinancePaymentRecord" WHERE "orderCode" = 'ORD-2026-0042' AND "verificationStatus" = 'CONFIRMED';`
    )
  );
  const pendingHalala = Number(
    runPsql(
      user,
      targetDb,
      `SELECT COALESCE(SUM("amountMinor"), 0) FROM "FinancePaymentRecord" WHERE "orderCode" = 'ORD-2026-0042' AND "verificationStatus" = 'PENDING_CONFIRMATION';`
    )
  );
  const ord42Doors = runPsql(
    user,
    targetDb,
    `SELECT COUNT(*) || '|' || COUNT(*) FILTER (WHERE "locationKind" = 'ready' AND "qualityStatus" = 'PASSED' AND "delivered" = false) FROM "ProductionBoardDoor" WHERE "orderCode" = 'ORD-2026-0042';`
  );
  const deliveredInReady = Number(
    runPsql(
      user,
      targetDb,
      `SELECT COUNT(*) FROM "ProductionBoardDoor" WHERE "delivered" = true AND "locationKind" = 'ready';`
    )
  );

  const checks = {
    migrationsCount,
    finOrder,
    confirmedHalala,
    pendingHalala,
    ord42Doors,
    deliveredInReady,
  };

  if (migrationsCount < 2) {
    throw new Error(`Restore verify failed: expected >= 2 applied migrations, got ${migrationsCount}`);
  }
  if (finOrder !== "2602450|1500") {
    throw new Error(`Restore verify failed: expected ORD-2026-0042 2602450|1500, got ${finOrder}`);
  }
  if (confirmedHalala !== 1000000) {
    throw new Error(`Restore verify failed: expected confirmedHalala=1000000, got ${confirmedHalala}`);
  }
  if (pendingHalala !== 500000) {
    throw new Error(`Restore verify failed: expected pendingHalala=500000, got ${pendingHalala}`);
  }
  if (ord42Doors !== "12|7") {
    throw new Error(`Restore verify failed: expected ORD-2026-0042 doors 12|7, got ${ord42Doors}`);
  }
  if (deliveredInReady !== 0) {
    throw new Error(`Restore verify failed: expected 0 delivered doors in 'ready', got ${deliveredInReady}`);
  }

  return checks;
}

function main() {
  const envMap = parseEnvFile(ENV_PATH);
  const pgUser = envMap.POSTGRES_USER || "sindean";
  const pgDb = envMap.POSTGRES_DB || "sindean_erp";

  const cmd = process.argv[2] || "backup";

  if (cmd === "restore") {
    const dumpPath = process.argv[3];
    const targetDb = process.argv[4];
    if (!dumpPath || !targetDb) {
      console.error("Usage: node scripts/db-backup-restore.mjs restore <dumpPath> <targetDb>");
      process.exit(1);
    }
    restoreDumpToDb(pgUser, path.resolve(dumpPath), targetDb);
    console.log(`[db-backup] Successfully restored ${dumpPath} -> ${targetDb}`);
    return;
  }

  // Default command: backup
  const verifyRestore = process.argv.includes("--verify-restore");
  const retainArg = process.argv.find((a) => a.startsWith("--retain="));
  const retainCount = Math.max(1, Number(retainArg?.split("=")[1] || "14") || 14);

  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const now = new Date();
  const stamp = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, "0"),
    String(now.getUTCDate()).padStart(2, "0"),
    "_",
    String(now.getUTCHours()).padStart(2, "0"),
    String(now.getUTCMinutes()).padStart(2, "0"),
    String(now.getUTCSeconds()).padStart(2, "0"),
  ].join("");

  const dumpFileName = `${pgDb}_${stamp}.dump`;
  const dumpPath = path.join(BACKUP_DIR, dumpFileName);
  const shaPath = `${dumpPath}.sha256`;

  const dumpRes = spawnSync(
    "docker",
    [
      "exec",
      CONTAINER,
      "pg_dump",
      "-U",
      pgUser,
      "-d",
      pgDb,
      "--format=custom",
      "--no-owner",
      "--no-privileges",
    ],
    { maxBuffer: 256 * 1024 * 1024 }
  );
  if (dumpRes.status !== 0) {
    throw new Error(
      `pg_dump failed (${dumpRes.status}): ${dumpRes.stderr?.toString("utf8") || ""}`
    );
  }

  fs.writeFileSync(dumpPath, dumpRes.stdout);
  const sha256 = crypto.createHash("sha256").update(dumpRes.stdout).digest("hex");
  fs.writeFileSync(shaPath, `${sha256}  ${dumpFileName}\n`, "utf8");

  console.log(
    `[db-backup] Created ${dumpFileName} (${dumpRes.stdout.length} bytes, sha256=${sha256.slice(0, 16)}...)`
  );

  // Retention rotation
  const existingDumps = fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.startsWith(`${pgDb}_`) && f.endsWith(".dump"))
    .sort()
    .reverse();
  for (const stale of existingDumps.slice(retainCount)) {
    fs.rmSync(path.join(BACKUP_DIR, stale), { force: true });
    fs.rmSync(path.join(BACKUP_DIR, `${stale}.sha256`), { force: true });
  }

  if (verifyRestore) {
    const verifyDb = `${pgDb}_restore_verify`;
    console.log(`[db-backup] Restoring ${dumpFileName} into fresh database "${verifyDb}"...`);
    try {
      restoreDumpToDb(pgUser, dumpPath, verifyDb);
      const checks = verifyRestoredDatabase(pgUser, verifyDb);
      console.log(
        `[db-backup] RESTORE VERIFICATION PASSED: ${JSON.stringify(checks)}`
      );
    } finally {
      runPsql(
        pgUser,
        "postgres",
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${verifyDb}' AND pid <> pg_backend_pid();`
      );
      runPsql(pgUser, "postgres", `DROP DATABASE IF EXISTS "${verifyDb}";`);
      console.log(`[db-backup] Cleaned up temporary database "${verifyDb}".`);
    }
  }
}

main();
