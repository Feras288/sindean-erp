#!/usr/bin/env node
/**
 * SINDEAN P0-3 — Finance projection drift detector & repair (`pnpm db:reconcile-finance`).
 *
 * Compares the denormalized `OrderDetailRecord.paymentsJson` projection of every order
 * against the authoritative Screen 15 ledger (`FinancePaymentRecord`) and reports any
 * drift in confirmed / pending totals. With `--apply` it rebuilds `paymentsJson` from the
 * ledger (preserving the order record itself) and appends an audit entry.
 *
 * Usage:
 *   node scripts/reconcile-finance-projections.mjs           # dry run (report only)
 *   node scripts/reconcile-finance-projections.mjs --apply   # repair drifted projections
 *   DATABASE_URL=... node scripts/reconcile-finance-projections.mjs
 *
 * Exit code 2 in dry-run mode when drift is found (usable as a CI / cron health check).
 */

import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const ROOT = process.cwd();
const APPLY = process.argv.includes("--apply");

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

const METHOD_TO_ORDER360 = {
  BANK_TRANSFER: "bank_transfer",
  CASH_WITH_REP: "cash_with_rep",
  CASH_AT_FACTORY: "cash_with_rep",
  POS_MADA: "pos_mada",
};
const METHOD_LABEL_AR = {
  BANK_TRANSFER: "تحويل بنكي",
  CASH_WITH_REP: "نقد مع المندوب",
  CASH_AT_FACTORY: "نقد في المصنع",
  POS_MADA: "نقاط بيع مدى",
  CERTIFIED_CHEQUE: "شيك مصدق",
  OTHER: "أخرى",
};
const STATUS_TO_ORDER360 = {
  CONFIRMED: "CONFIRMED",
  PENDING_CONFIRMATION: "PENDING_VERIFICATION",
  REJECTED: "REJECTED",
  CANCELLED_BEFORE_CONFIRMATION: "CANCELLED",
};

function sumProjection(paymentsJson) {
  const list = Array.isArray(paymentsJson) ? paymentsJson : [];
  let confirmed = 0;
  let pending = 0;
  for (const p of list) {
    const amount = Number.isInteger(p?.amountHalala) ? p.amountHalala : 0;
    if (p?.status === "CONFIRMED") confirmed += amount;
    else if (p?.status === "PENDING_VERIFICATION" || p?.status === "RECORDED") pending += amount;
  }
  return { confirmed, pending };
}

const prisma = new PrismaClient();

async function main() {
  const [details, ledgerRows] = await Promise.all([
    prisma.orderDetailRecord.findMany({
      select: { orderCode: true, paymentsJson: true, auditEventsJson: true },
    }),
    prisma.financePaymentRecord.findMany({ orderBy: { recordedAt: "asc" } }),
  ]);

  const ledgerByOrder = new Map();
  for (const row of ledgerRows) {
    const list = ledgerByOrder.get(row.orderCode) ?? [];
    list.push(row);
    ledgerByOrder.set(row.orderCode, list);
  }

  const drifted = [];
  for (const detail of details) {
    const ledger = ledgerByOrder.get(detail.orderCode);
    if (!ledger) continue; // order not (yet) in the finance ledger
    const ledgerConfirmed = ledger
      .filter((p) => p.verificationStatus === "CONFIRMED")
      .reduce((s, p) => s + p.amountMinor, 0);
    const ledgerPending = ledger
      .filter((p) => p.verificationStatus === "PENDING_CONFIRMATION")
      .reduce((s, p) => s + p.amountMinor, 0);
    const projection = sumProjection(detail.paymentsJson);
    if (projection.confirmed !== ledgerConfirmed || projection.pending !== ledgerPending) {
      drifted.push({ detail, ledger, projection, ledgerConfirmed, ledgerPending });
    }
  }

  console.log(`Orders compared against the finance ledger: ${details.length}`);
  console.log(`Drifted projections: ${drifted.length}`);
  for (const d of drifted) {
    console.log(
      `  - ${d.detail.orderCode}: projection confirmed=${d.projection.confirmed} pending=${d.projection.pending}` +
        ` | ledger confirmed=${d.ledgerConfirmed} pending=${d.ledgerPending} (halala)`
    );
  }

  if (!APPLY) {
    if (drifted.length > 0) {
      console.log("\nDry run only. Re-run with --apply to rebuild the drifted projections from the ledger.");
      process.exitCode = 2;
    }
    return;
  }

  const now = new Date();
  for (const d of drifted) {
    const rebuilt = d.ledger.map((p) => ({
      paymentRef: p.paymentId,
      amountHalala: p.amountMinor,
      method: METHOD_TO_ORDER360[p.method] ?? "bank_transfer",
      methodLabelAr: METHOD_LABEL_AR[p.method] ?? p.method,
      recordedAt: p.recordedAt.toISOString(),
      recordedBy: p.recordedBy,
      repName: p.salesRepName,
      status: STATUS_TO_ORDER360[p.verificationStatus] ?? "PENDING_VERIFICATION",
      confirmedAt: p.confirmedAt ? p.confirmedAt.toISOString() : null,
      confirmedBy: p.confirmedBy,
      receiptFileName: null,
      notesAr: p.notesAr,
    }));
    const audit = Array.isArray(d.detail.auditEventsJson) ? d.detail.auditEventsJson : [];
    audit.push({
      eventId: `AUD-RECON-${now.getTime()}-${d.detail.orderCode}`,
      category: "payment",
      titleAr: "إعادة بناء سجل الدفعات من دفتر المالية المعتمد",
      descriptionAr:
        "مصالحة آلية: تمت مزامنة سجل الدفعات المعروض مع دفتر المالية (الشاشة 15) دون تعديل أي دفعة.",
      actorName: "مصالحة النظام المالية",
      actorRoleAr: "عملية نظام (P0-3)",
      occurredAt: now.toISOString(),
      entityRef: d.detail.orderCode,
      beforeValueAr: `مؤكد ${d.projection.confirmed} / معلق ${d.projection.pending} هللة`,
      afterValueAr: `مؤكد ${d.ledgerConfirmed} / معلق ${d.ledgerPending} هللة`,
    });
    await prisma.orderDetailRecord.update({
      where: { orderCode: d.detail.orderCode },
      data: { paymentsJson: rebuilt, auditEventsJson: audit },
    });
  }
  console.log(`\nRepaired ${drifted.length} projection(s) from the finance ledger.`);
}

main()
  .catch((err) => {
    console.error("Finance reconciliation failed:", err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
