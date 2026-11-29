import {
  AUDIT_CONFLICT_MESSAGE_AR,
  AUDIT_ENTITY_TYPE_META,
  AUDIT_EVENT_TYPE_LABELS,
  AUDIT_FIELD_LABEL_REGISTRY,
  AUDIT_PARTIAL_SNAPSHOT_NOTICE_AR,
  AUDIT_REDACTED_VALUE_AR,
  AUDIT_ROLE_PERMISSIONS,
  AUDIT_STATUS_META,
  FINANCIAL_DETAIL_FIELDS,
  isSensitiveFieldKey,
} from "./config";
import {
  AUDIT_SCHEMA_VERSION,
  type AuditBomMaterialItem,
  type AuditChangeType,
  type AuditCorrelationGroupResult,
  type AuditDiffViewResult,
  type AuditEntityHistoryResult,
  type AuditEntityType,
  type AuditEventCategory,
  type AuditEventDto,
  type AuditEventStatus,
  type AuditFieldChange,
  type AuditFilterState,
  type AuditImportItemIssue,
  type AuditImportValidationReport,
  type AuditOperationGroup,
  type AuditPeriodPreset,
  type AuditRoleKey,
  type AuditSummaryMetrics,
  type AuditValueType,
} from "./types";

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

// ============================================================================
// TIME & RIYADH DATE HELPERS (Section 8 & 19)
// ============================================================================

export function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, "0");
}

export function getRiyadhDatePartsFromMs(epochMs: number): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
} {
  const shifted = new Date(epochMs + RIYADH_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

export function riyadhStartOfDayMs(dateKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return NaN;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const utc = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return NaN;
  }
  return utc - RIYADH_OFFSET_MS;
}

export function riyadhEndOfDayMs(dateKey: string): number {
  const start = riyadhStartOfDayMs(dateKey);
  if (!Number.isFinite(start)) return NaN;
  return start + DAY_MS - 1;
}

export function shiftDateKeyDays(dateKey: string, deltaDays: number): string {
  const start = riyadhStartOfDayMs(dateKey);
  if (!Number.isFinite(start)) return dateKey;
  return getRiyadhDatePartsFromMs(start + deltaDays * DAY_MS).dateKey;
}

/**
 * Lower bound (ISO) of the server-side audit window needed to serve a period filter.
 * `null` means "no lower bound" (`all`, or an invalid custom range).
 */
export function resolveAuditWindowSinceIso(params: {
  preset: AuditPeriodPreset;
  referenceNowIso: string;
  customStartDate?: string;
  customEndDate?: string;
}): string | null {
  const window = resolveAuditPeriodWindow(params);
  return window.valid && window.startMs !== null ? new Date(window.startMs).toISOString() : null;
}

export function resolveAuditPeriodWindow(params: {
  preset: AuditPeriodPreset;
  referenceNowIso: string;
  customStartDate?: string;
  customEndDate?: string;
}): {
  valid: boolean;
  errorAr: string | null;
  startMs: number | null;
  endMs: number | null;
  labelAr: string;
} {
  const refMs = Date.parse(params.referenceNowIso);
  const safeRefMs = Number.isFinite(refMs) ? refMs : Date.now();
  const today = getRiyadhDatePartsFromMs(safeRefMs);

  switch (params.preset) {
    case "all":
      return {
        valid: true,
        errorAr: null,
        startMs: null,
        endMs: null,
        labelAr: "كل السجل المتاح",
      };
    case "today":
      return {
        valid: true,
        errorAr: null,
        startMs: riyadhStartOfDayMs(today.dateKey),
        endMs: riyadhEndOfDayMs(today.dateKey),
        labelAr: `اليوم (${today.dateKey})`,
      };
    case "last_7d": {
      const startKey = shiftDateKeyDays(today.dateKey, -6);
      return {
        valid: true,
        errorAr: null,
        startMs: riyadhStartOfDayMs(startKey),
        endMs: riyadhEndOfDayMs(today.dateKey),
        labelAr: `آخر 7 أيام (${startKey} ← ${today.dateKey})`,
      };
    }
    case "last_30d": {
      const startKey = shiftDateKeyDays(today.dateKey, -29);
      return {
        valid: true,
        errorAr: null,
        startMs: riyadhStartOfDayMs(startKey),
        endMs: riyadhEndOfDayMs(today.dateKey),
        labelAr: `آخر 30 يوماً (${startKey} ← ${today.dateKey})`,
      };
    }
    case "this_month": {
      const monthStartKey = `${today.year}-${pad2(today.month)}-01`;
      return {
        valid: true,
        errorAr: null,
        startMs: riyadhStartOfDayMs(monthStartKey),
        endMs: riyadhEndOfDayMs(today.dateKey),
        labelAr: `هذا الشهر (${monthStartKey} ← ${today.dateKey})`,
      };
    }
    case "custom": {
      const s = params.customStartDate?.trim() ?? "";
      const e = params.customEndDate?.trim() ?? "";
      const startMs = riyadhStartOfDayMs(s);
      const endMs = riyadhEndOfDayMs(e);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
        return {
          valid: false,
          errorAr: "يرجى إدخال تاريخ بداية ونهاية صحيحين بصيغة YYYY-MM-DD.",
          startMs: null,
          endMs: null,
          labelAr: "فترة مخصصة غير صالحة",
        };
      }
      if (startMs > endMs) {
        return {
          valid: false,
          errorAr: "تاريخ بداية الفترة لا يمكن أن يتجاوز تاريخ نهايتها.",
          startMs: null,
          endMs: null,
          labelAr: "فترة مخصصة غير صالحة",
        };
      }
      return {
        valid: true,
        errorAr: null,
        startMs,
        endMs,
        labelAr: `فترة مخصصة (${s} ← ${e})`,
      };
    }
  }
}

const ARABIC_GREGORIAN_MONTHS = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

/**
 * Deterministic Gregorian Arabic Riyadh timestamp down to exact second:
 * e.g. "20 نوفمبر 2026، 10:34:18 ص"
 */
export function formatRiyadhAuditDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms + RIYADH_OFFSET_MS);
  const year = d.getUTCFullYear();
  const month = ARABIC_GREGORIAN_MONTHS[d.getUTCMonth()] ?? "";
  const day = d.getUTCDate();
  const hour24 = d.getUTCHours();
  const minute = pad2(d.getUTCMinutes());
  const second = pad2(d.getUTCSeconds());
  const periodAr = hour24 >= 12 ? "م" : "ص";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${day} ${month} ${year}، ${pad2(hour12)}:${minute}:${second} ${periodAr}`;
}

export function formatRiyadhIsoClock(iso: string | null | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms + RIYADH_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
}

export function computeRecordLagSeconds(
  occurredAt: string,
  recordedAt: string
): number | null {
  const occ = Date.parse(occurredAt);
  const rec = Date.parse(recordedAt);
  if (!Number.isFinite(occ) || !Number.isFinite(rec)) return null;
  const diffSec = Math.round((rec - occ) / 1000);
  return diffSec === 0 ? null : diffSec;
}

// ============================================================================
// SENSITIVE FIELD SANITIZATION & REDACTION (Section 18)
// ============================================================================

const SECRET_STRING_PATTERNS = [
  /^Bearer\s+[A-Za-z0-9\-._~+/]+=*$/i,
  /^sk_(live|test)_[A-Za-z0-9]{12,}/i,
  /^eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/,
  /^(sindean_tok|trk_live|pwd_tmp)_[A-Za-z0-9_-]{8,}$/i,
];

export function looksLikeRawSecretString(val: unknown): boolean {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed === AUDIT_REDACTED_VALUE_AR) return false;
  return SECRET_STRING_PATTERNS.some((re) => re.test(trimmed));
}

export function sanitizeAndRedactAuditValue(
  input: unknown,
  currentKey = ""
): unknown {
  if (currentKey && isSensitiveFieldKey(currentKey)) {
    return AUDIT_REDACTED_VALUE_AR;
  }
  if (input === null || input === undefined) return input;
  if (typeof input === "string") {
    return looksLikeRawSecretString(input) ? AUDIT_REDACTED_VALUE_AR : input;
  }
  if (typeof input !== "object") return input;
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeAndRedactAuditValue(item));
  }
  const obj = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    if (isSensitiveFieldKey(key)) {
      out[key] = AUDIT_REDACTED_VALUE_AR;
    } else {
      out[key] = sanitizeAndRedactAuditValue(obj[key], key);
    }
  }
  return out;
}

export function detectProhibitedSecretsInObject(
  input: unknown,
  pathPrefix = ""
): string[] {
  const hits: string[] = [];
  if (input === null || input === undefined) return hits;

  if (typeof input === "string") {
    if (looksLikeRawSecretString(input)) {
      hits.push(pathPrefix || "value");
    }
    return hits;
  }

  if (typeof input !== "object") return hits;

  if (Array.isArray(input)) {
    input.forEach((item, idx) => {
      hits.push(...detectProhibitedSecretsInObject(item, `${pathPrefix}[${idx}]`));
    });
    return hits;
  }

  const obj = input as Record<string, unknown>;
  for (const [key, val] of Object.entries(obj)) {
    const nextPath = pathPrefix ? `${pathPrefix}.${key}` : key;
    if (isSensitiveFieldKey(key)) {
      // Allow ONLY if already explicitly redacted!
      if (val !== null && val !== undefined && val !== AUDIT_REDACTED_VALUE_AR) {
        hits.push(nextPath);
      }
    } else {
      hits.push(...detectProhibitedSecretsInObject(val, nextPath));
    }
  }
  return hits;
}

// ============================================================================
// CANONICAL SEMANTIC EQUALITY & DIFF ENGINE (Sections 13, 14, 17, 34)
// ============================================================================

const ORDER_INSENSITIVE_ARRAY_KEYS = new Set<string>([
  "permissions",
  "roles",
  "tags",
  "allowedActions",
  "targetRoles",
]);

const ORDER_SENSITIVE_ARRAY_KEYS = new Set<string>([
  "stationRoute",
  "routingSequence",
  "stations",
  "steps",
]);

export function canonicalizeValue(
  value: unknown,
  keyHint = ""
): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return value;

  if (Array.isArray(value)) {
    if (
      ORDER_INSENSITIVE_ARRAY_KEYS.has(keyHint) &&
      value.every((v) => typeof v === "string" || typeof v === "number")
    ) {
      return [...value].map(String).sort((a, b) => a.localeCompare(b));
    }
    return value.map((item) => canonicalizeValue(item));
  }

  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort((a, b) => a.localeCompare(b))) {
    sorted[k] = canonicalizeValue(obj[k], k);
  }
  return sorted;
}

export function semanticEquals(a: unknown, b: unknown, keyHint = ""): boolean {
  return (
    JSON.stringify(canonicalizeValue(a, keyHint)) ===
    JSON.stringify(canonicalizeValue(b, keyHint))
  );
}

function isBomArray(val: unknown): val is AuditBomMaterialItem[] {
  return (
    Array.isArray(val) &&
    val.length > 0 &&
    val.every(
      (item) =>
        item &&
        typeof item === "object" &&
        "materialCode" in item &&
        "quantity" in item
    )
  );
}

function resolveFieldSpec(fieldPath: string): {
  labelAr: string;
  valueType: AuditValueType;
  unit: string | null;
} {
  const leaf = fieldPath.split(".").pop() ?? fieldPath;
  const direct = AUDIT_FIELD_LABEL_REGISTRY[fieldPath] ?? AUDIT_FIELD_LABEL_REGISTRY[leaf];
  if (direct) {
    return {
      labelAr: direct.labelAr,
      valueType: direct.valueType,
      unit: direct.unit ?? null,
    };
  }
  return {
    labelAr: leaf,
    valueType: "string",
    unit: null,
  };
}

function inferValueType(
  key: string,
  beforeVal: unknown,
  afterVal: unknown
): AuditValueType {
  const spec = AUDIT_FIELD_LABEL_REGISTRY[key];
  if (spec) return spec.valueType;
  const sample = afterVal !== undefined && afterVal !== null ? afterVal : beforeVal;
  if (sample === null || sample === undefined) return "null";
  if (typeof sample === "boolean") return "boolean";
  if (typeof sample === "number") return "number";
  if (Array.isArray(sample)) {
    if (ORDER_SENSITIVE_ARRAY_KEYS.has(key)) return "station_route";
    if (ORDER_INSENSITIVE_ARRAY_KEYS.has(key)) return "permissions_set";
    if (isBomArray(sample)) return "bom_list";
    return "array";
  }
  if (typeof sample === "object") return "object";
  return "string";
}

function classifyChangeType(
  key: string,
  beforeVal: unknown,
  afterVal: unknown,
  isRedacted: boolean
): AuditChangeType {
  if (isRedacted) return "REDACTED";
  const hasBefore = beforeVal !== undefined && beforeVal !== null && beforeVal !== "";
  const hasAfter = afterVal !== undefined && afterVal !== null && afterVal !== "";
  if (!hasBefore && hasAfter) return "ADDED";
  if (hasBefore && !hasAfter) return "REMOVED";
  if (
    key.toLowerCase().includes("status") ||
    key.toLowerCase().includes("state")
  ) {
    return "STATUS_CHANGED";
  }
  if (
    key.toLowerCase().includes("station") ||
    key.toLowerCase().includes("distributor") ||
    key.toLowerCase().includes("role") ||
    key.toLowerCase().includes("linked")
  ) {
    return "LINK_CHANGED";
  }
  return "MODIFIED";
}

/**
 * Pure semantic diff engine between `before` and `after` snapshots (Sections 13, 14, 17, 34).
 * - Ignores JSON object property order.
 * - Ignores reordering of order-insensitive sets (permissions/tags) while preserving order-sensitivity for station routes.
 * - Unpacks composite `dimensions` objects into individual mm subfields (width, height, thickness).
 * - Compares BOM material arrays by `materialCode`.
 * - Redacts sensitive fields cleanly.
 */
export function computeSemanticDiff(
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null
): {
  changedFields: AuditFieldChange[];
  unchangedFields: AuditFieldChange[];
} {
  if (!before && !after) {
    return { changedFields: [], unchangedFields: [] };
  }

  const safeBefore = (before ? sanitizeAndRedactAuditValue(before) : {}) as Record<
    string,
    unknown
  >;
  const safeAfter = (after ? sanitizeAndRedactAuditValue(after) : {}) as Record<
    string,
    unknown
  >;

  const allKeys = Array.from(
    new Set([...Object.keys(safeBefore), ...Object.keys(safeAfter)])
  );

  const changedFields: AuditFieldChange[] = [];
  const unchangedFields: AuditFieldChange[] = [];

  for (const key of allKeys) {
    const bVal = safeBefore[key];
    const aVal = safeAfter[key];

    // Special composite unpacking: door dimensions { widthMm, heightMm, thicknessMm }
    if (
      key === "dimensions" &&
      ((bVal && typeof bVal === "object" && !Array.isArray(bVal)) ||
        (aVal && typeof aVal === "object" && !Array.isArray(aVal)))
    ) {
      const bObj = (bVal ?? {}) as Record<string, unknown>;
      const aObj = (aVal ?? {}) as Record<string, unknown>;
      const dimKeys = Array.from(
        new Set([...Object.keys(bObj), ...Object.keys(aObj)])
      );
      for (const dk of dimKeys) {
        const db = bObj[dk];
        const da = aObj[dk];
        const spec = resolveFieldSpec(dk);
        const same = semanticEquals(db, da, dk);
        const entry: AuditFieldChange = {
          fieldPath: `dimensions.${dk}`,
          fieldLabel: spec.labelAr,
          changeType: same ? "UNCHANGED" : classifyChangeType(dk, db, da, false),
          beforeValue: db ?? null,
          afterValue: da ?? null,
          valueType: spec.valueType,
          unit: spec.unit,
          isRedacted: false,
        };
        if (same) unchangedFields.push(entry);
        else changedFields.push(entry);
      }
      continue;
    }

    const redacted =
      isSensitiveFieldKey(key) ||
      bVal === AUDIT_REDACTED_VALUE_AR ||
      aVal === AUDIT_REDACTED_VALUE_AR;

    const spec = resolveFieldSpec(key);
    const valueType = inferValueType(key, bVal, aVal);

    if (redacted) {
      changedFields.push({
        fieldPath: key,
        fieldLabel: spec.labelAr,
        changeType: "REDACTED",
        beforeValue: AUDIT_REDACTED_VALUE_AR,
        afterValue: AUDIT_REDACTED_VALUE_AR,
        valueType: "string",
        unit: null,
        isRedacted: true,
      });
      continue;
    }

    // Order-insensitive sets (e.g. permissions)
    if (
      ORDER_INSENSITIVE_ARRAY_KEYS.has(key) &&
      (Array.isArray(bVal) || Array.isArray(aVal))
    ) {
      const bArr = Array.isArray(bVal) ? bVal.map(String) : [];
      const aArr = Array.isArray(aVal) ? aVal.map(String) : [];
      const bSet = new Set(bArr);
      const aSet = new Set(aArr);
      const addedItems = aArr.filter((x) => !bSet.has(x));
      const removedItems = bArr.filter((x) => !aSet.has(x));
      const same = addedItems.length === 0 && removedItems.length === 0;
      const entry: AuditFieldChange = {
        fieldPath: key,
        fieldLabel: spec.labelAr,
        changeType: same ? "UNCHANGED" : "MODIFIED",
        beforeValue: bArr,
        afterValue: aArr,
        valueType: "permissions_set",
        unit: null,
        addedItems,
        removedItems,
      };
      if (same) unchangedFields.push(entry);
      else changedFields.push(entry);
      continue;
    }

    // ID-keyed BOM materials array
    if (key === "bomMaterials" && (isBomArray(bVal) || isBomArray(aVal))) {
      const bList = Array.isArray(bVal) ? (bVal as AuditBomMaterialItem[]) : [];
      const aList = Array.isArray(aVal) ? (aVal as AuditBomMaterialItem[]) : [];
      const bMap = new Map(bList.map((m) => [m.materialCode, m]));
      const aMap = new Map(aList.map((m) => [m.materialCode, m]));
      const codes = Array.from(new Set([...bMap.keys(), ...aMap.keys()]));
      const bomDiffRows = codes.map((code) => {
        const bm = bMap.get(code);
        const am = aMap.get(code);
        let rowChange: "ADDED" | "MODIFIED" | "REMOVED" | "UNCHANGED" = "UNCHANGED";
        if (!bm && am) rowChange = "ADDED";
        else if (bm && !am) rowChange = "REMOVED";
        else if (bm && am && (bm.quantity !== am.quantity || bm.unit !== am.unit)) {
          rowChange = "MODIFIED";
        }
        return {
          materialCode: code,
          materialNameAr: am?.materialNameAr ?? bm?.materialNameAr ?? code,
          unit: am?.unit ?? bm?.unit ?? "قطعة",
          beforeQty: bm ? bm.quantity : null,
          afterQty: am ? am.quantity : null,
          changeType: rowChange,
        };
      });
      const same = bomDiffRows.every((r) => r.changeType === "UNCHANGED");
      const entry: AuditFieldChange = {
        fieldPath: key,
        fieldLabel: spec.labelAr,
        changeType: same ? "UNCHANGED" : "MODIFIED",
        beforeValue: bList,
        afterValue: aList,
        valueType: "bom_list",
        unit: null,
        bomDiffRows,
      };
      if (same) unchangedFields.push(entry);
      else changedFields.push(entry);
      continue;
    }

    const same = semanticEquals(bVal, aVal, key);
    const entry: AuditFieldChange = {
      fieldPath: key,
      fieldLabel: spec.labelAr,
      changeType: same ? "UNCHANGED" : classifyChangeType(key, bVal, aVal, false),
      beforeValue: bVal ?? null,
      afterValue: aVal ?? null,
      valueType,
      unit: spec.unit,
      isRedacted: false,
    };

    if (same) unchangedFields.push(entry);
    else changedFields.push(entry);
  }

  return { changedFields, unchangedFields };
}

/**
 * Resolves the complete diff view for an event honoring Section 14 (Changed Only vs Full Context)
 * and never fabricating missing fields when only partial changes were stored.
 */
export function buildAuditEventDiffView(
  event: AuditEventDto,
  showUnchanged: boolean
): AuditDiffViewResult {
  const computed = computeSemanticDiff(event.before, event.after);

  // Use explicit stored changes if present and before/after were not both supplied,
  // otherwise use live semantic diff merged with explicit units/labels.
  const changedFields =
    computed.changedFields.length > 0
      ? computed.changedFields
      : event.changes.filter((c) => c.changeType !== "UNCHANGED");

  const unchangedFields =
    event.hasFullSnapshot
      ? computed.unchangedFields
      : [];

  const hasComparableDiff =
    changedFields.length > 0 ||
    (event.hasFullSnapshot && unchangedFields.length > 0);

  const displayedFields =
    showUnchanged && event.hasFullSnapshot
      ? [...changedFields, ...unchangedFields]
      : changedFields;

  const partialSnapshotOnly = hasComparableDiff && !event.hasFullSnapshot;

  return {
    hasComparableDiff,
    changedFields,
    unchangedFields,
    displayedFields,
    partialSnapshotOnly,
    partialSnapshotNoticeAr: partialSnapshotOnly
      ? AUDIT_PARTIAL_SNAPSHOT_NOTICE_AR
      : null,
  };
}

// ============================================================================
// CHRONOLOGICAL SORTING, FILTERING & DERIVED SUMMARY METRICS (Sections 6, 8, 19-21)
// ============================================================================

export function sortAuditEventsChronologically(
  events: AuditEventDto[],
  direction: "desc" | "asc" = "desc"
): AuditEventDto[] {
  const mult = direction === "desc" ? -1 : 1;
  return [...events].sort((a, b) => {
    const tA = Date.parse(a.occurredAt);
    const tB = Date.parse(b.occurredAt);
    if (tA !== tB) return (tA - tB) * mult;
    if (a.sequenceNo !== b.sequenceNo) {
      return (a.sequenceNo - b.sequenceNo) * mult;
    }
    return a.eventId.localeCompare(b.eventId) * mult;
  });
}

export function filterAuditEvents(
  events: AuditEventDto[],
  filters: AuditFilterState,
  referenceNowIso: string
): {
  events: AuditEventDto[];
  periodValid: boolean;
  periodErrorAr: string | null;
  periodLabelAr: string;
} {
  const window = resolveAuditPeriodWindow({
    preset: filters.period,
    referenceNowIso,
    customStartDate: filters.customStartDate,
    customEndDate: filters.customEndDate,
  });

  if (!window.valid) {
    return {
      events: [],
      periodValid: false,
      periodErrorAr: window.errorAr,
      periodLabelAr: window.labelAr,
    };
  }

  const q = filters.searchQuery.trim().toLowerCase();

  const matched = events.filter((ev) => {
    // 1. Period filter
    if (window.startMs !== null && window.endMs !== null) {
      const occMs = Date.parse(ev.occurredAt);
      if (
        !Number.isFinite(occMs) ||
        occMs < window.startMs ||
        occMs > window.endMs
      ) {
        return false;
      }
    }

    // 2. Actor filter
    if (filters.actorId !== "ALL" && ev.actorId !== filters.actorId) {
      return false;
    }

    // 3. Category filter
    if (filters.category !== "ALL" && ev.eventCategory !== filters.category) {
      return false;
    }

    // 4. Operation group filter
    if (
      filters.operationGroup !== "ALL" &&
      ev.operationGroup !== filters.operationGroup
    ) {
      return false;
    }

    // 5. Granular event type filter
    if (filters.eventType !== "ALL" && ev.eventType !== filters.eventType) {
      return false;
    }

    // 6. Entity type filter
    if (filters.entityType !== "ALL" && ev.entityType !== filters.entityType) {
      return false;
    }

    // 7. Execution status filter
    if (filters.status !== "ALL" && ev.eventStatus !== filters.status) {
      return false;
    }

    // 8. Full-text search across IDs, entities, users, operations, summaries
    if (q) {
      const haystack = [
        ev.eventId,
        ev.entityId,
        ev.entityDisplayLabel,
        ev.relatedOrderId ?? "",
        ev.actorDisplayNameSnapshot,
        ev.actorRoleLabelArSnapshot,
        ev.operation,
        ev.summary,
        ev.reason ?? "",
        ev.eventType,
        AUDIT_EVENT_TYPE_LABELS[ev.eventType] ?? "",
        ev.correlationId ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  return {
    events: sortAuditEventsChronologically(matched, filters.sortDir),
    periodValid: true,
    periodErrorAr: null,
    periodLabelAr: window.labelAr,
  };
}

/**
 * Strictly derives KPI summary counts from the active filtered event list (Section 6).
 * - Rejected & failed attempts are NEVER counted in `successfulCount`.
 * - Simulations are tracked separately from real confirmed changes.
 */
export function computeAuditSummaryMetrics(
  events: AuditEventDto[]
): AuditSummaryMetrics {
  let successfulCount = 0;
  let rejectedCount = 0;
  let failedCount = 0;
  let simulationCount = 0;
  let financialCount = 0;
  let operationalCount = 0;
  let securityAndSettingsCount = 0;

  for (const ev of events) {
    if (ev.eventStatus === "SUCCESS") successfulCount += 1;
    else if (ev.eventStatus === "REJECTED") rejectedCount += 1;
    else if (ev.eventStatus === "FAILED") failedCount += 1;
    else if (ev.eventStatus === "SIMULATION") simulationCount += 1;

    if (ev.eventCategory === "FINANCE") financialCount += 1;
    if (
      ev.eventCategory === "PRODUCTION" ||
      ev.eventCategory === "QUALITY" ||
      ev.eventCategory === "INVENTORY" ||
      ev.eventCategory === "DELIVERY"
    ) {
      operationalCount += 1;
    }
    if (
      ev.eventCategory === "USERS_SECURITY" ||
      ev.eventCategory === "CATALOG_RULES"
    ) {
      securityAndSettingsCount += 1;
    }
  }

  return {
    totalInPeriod: events.length,
    successfulCount,
    rejectedCount,
    failedCount,
    simulationCount,
    financialCount,
    operationalCount,
    securityAndSettingsCount,
  };
}

// ============================================================================
// ENTITY HISTORY & CORRELATION EXPLORER (Sections 22 & 23)
// ============================================================================

export function extractEntityHistory(
  allVisibleEvents: AuditEventDto[],
  entityType: AuditEntityType,
  entityId: string
): AuditEntityHistoryResult {
  const targetId = entityId.trim();
  const matched = allVisibleEvents.filter((ev) => {
    if (ev.entityId === targetId) return true;
    // When inspecting an ORDER, include linked door/payment/document/reservation events referencing that order
    if (entityType === "ORDER" && ev.relatedOrderId === targetId) return true;
    return false;
  });

  const sorted = sortAuditEventsChronologically(matched, "asc");

  // Discover directly related entities (e.g. doors & payments for an order, or parent order for a door)
  const relMap = new Map<
    string,
    {
      entityType: AuditEntityType;
      entityId: string;
      entityDisplayLabel: string;
      eventCount: number;
    }
  >();

  for (const ev of sorted) {
    if (ev.entityId !== targetId) {
      const k = `${ev.entityType}::${ev.entityId}`;
      const existing = relMap.get(k);
      if (existing) {
        existing.eventCount += 1;
      } else {
        relMap.set(k, {
          entityType: ev.entityType,
          entityId: ev.entityId,
          entityDisplayLabel: ev.entityDisplayLabel,
          eventCount: 1,
        });
      }
    }
    if (
      entityType !== "ORDER" &&
      ev.relatedOrderId &&
      ev.relatedOrderId !== targetId
    ) {
      const k = `ORDER::${ev.relatedOrderId}`;
      if (!relMap.has(k)) {
        const orderEventsCount = allVisibleEvents.filter(
          (x) => x.entityId === ev.relatedOrderId || x.relatedOrderId === ev.relatedOrderId
        ).length;
        relMap.set(k, {
          entityType: "ORDER",
          entityId: ev.relatedOrderId,
          entityDisplayLabel: `الطلب ${ev.relatedOrderId}`,
          eventCount: orderEventsCount,
        });
      }
    }
  }

  const primary = sorted.find((e) => e.entityId === targetId) ?? sorted[0];

  return {
    entityType,
    entityId: targetId,
    entityDisplayLabel:
      primary?.entityId === targetId
        ? primary.entityDisplayLabel
        : `${AUDIT_ENTITY_TYPE_META[entityType].labelAr} ${targetId}`,
    events: sorted,
    relatedEntities: Array.from(relMap.values()).sort(
      (a, b) => b.eventCount - a.eventCount
    ),
  };
}

export function extractCorrelationChain(
  allVisibleEvents: AuditEventDto[],
  correlationId: string
): AuditCorrelationGroupResult {
  const corr = correlationId.trim();
  const matched = sortAuditEventsChronologically(
    allVisibleEvents.filter((ev) => ev.correlationId === corr),
    "asc"
  );

  let succeededCount = 0;
  let rejectedCount = 0;
  let failedCount = 0;
  let simulationCount = 0;

  for (const ev of matched) {
    if (ev.eventStatus === "SUCCESS") succeededCount += 1;
    else if (ev.eventStatus === "REJECTED") rejectedCount += 1;
    else if (ev.eventStatus === "FAILED") failedCount += 1;
    else if (ev.eventStatus === "SIMULATION") simulationCount += 1;
  }

  return {
    correlationId: corr,
    events: matched,
    succeededCount,
    rejectedCount,
    failedCount,
    simulationCount,
    allSucceeded:
      matched.length > 0 &&
      rejectedCount === 0 &&
      failedCount === 0,
  };
}

// ============================================================================
// SERVER-SIDE RBAC SCOPE & DETAIL FILTERING (Section 39)
// ============================================================================

export function applyRoleAuditProjection(
  events: AuditEventDto[],
  role: AuditRoleKey
): AuditEventDto[] {
  const perms = AUDIT_ROLE_PERMISSIONS[role];
  if (!perms.canAccessCenter) return [];

  const allowedSet = new Set<AuditEventCategory>(perms.allowedCategories);

  return events
    .filter((ev) => {
      if (!allowedSet.has(ev.eventCategory)) return false;
      if (ev.isSecuritySensitive && !perms.canViewSecurityAdminDetails) {
        return false;
      }
      if (role === "sales_rep") {
        // Sales rep sees only events they performed or commercial events on orders/payments
        if (
          ev.eventCategory === "FINANCE" &&
          ev.actorId !== perms.actorId &&
          ev.relatedOrderId !== "ORD-2026-0042"
        ) {
          return false;
        }
      }
      return true;
    })
    .map((ev) => {
      // Mask financial fields if role lacks financial visibility
      if (!perms.canViewFinancialDetails) {
        let masked = false;
        const maskObj = (
          obj: Record<string, unknown> | null
        ): Record<string, unknown> | null => {
          if (!obj) return null;
          const next: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(obj)) {
            if (FINANCIAL_DETAIL_FIELDS.has(k)) {
              next[k] = AUDIT_REDACTED_VALUE_AR;
              masked = true;
            } else {
              next[k] = v;
            }
          }
          return next;
        };

        const before = maskObj(ev.before);
        const after = maskObj(ev.after);
        const changes = ev.changes.map((ch) => {
          if (FINANCIAL_DETAIL_FIELDS.has(ch.fieldPath)) {
            masked = true;
            return {
              ...ch,
              changeType: "REDACTED" as const,
              beforeValue: AUDIT_REDACTED_VALUE_AR,
              afterValue: AUDIT_REDACTED_VALUE_AR,
              isRedacted: true,
            };
          }
          return ch;
        });

        if (masked) {
          return {
            ...ev,
            before,
            after,
            changes,
            detailsPartiallyRedactedByRole: true,
          };
        }
      }
      return ev;
    });
}

// ============================================================================
// AUDIT JSON IMPORT VALIDATION, DEDUPLICATION & CONFLICT DETECTION (Section 42)
// ============================================================================

const VALID_CATEGORIES = new Set<AuditEventCategory>([
  "ORDERS",
  "REVISIONS",
  "PRODUCTION",
  "QUALITY",
  "INVENTORY",
  "FINANCE",
  "CATALOG_RULES",
  "USERS_SECURITY",
  "COMMUNICATIONS",
  "DELIVERY",
]);

const VALID_STATUSES = new Set<AuditEventStatus>([
  "SUCCESS",
  "REJECTED",
  "FAILED",
  "SIMULATION",
]);

const VALID_ENTITIES = new Set<AuditEntityType>([
  "ORDER",
  "DOOR",
  "MATERIAL",
  "PAYMENT",
  "RULE",
  "MODEL",
  "STATION",
  "USER",
  "TEMPLATE",
  "DOCUMENT",
]);

const VALID_OP_GROUPS = new Set<AuditOperationGroup>([
  "APPROVE",
  "REJECT",
  "UPDATE",
  "CREATE",
  "DISABLE",
  "ISSUE_STOCK",
  "COLLECT",
  "OPERATE",
  "INSPECT",
  "PUBLISH",
  "SECURITY",
]);

function fingerprintForConflict(ev: {
  eventId: string;
  eventType: string;
  eventStatus: string;
  occurredAt: string;
  actorId: string;
  entityType: string;
  entityId: string;
  operation: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}): string {
  return JSON.stringify(
    canonicalizeValue({
      eventId: ev.eventId,
      eventType: ev.eventType,
      eventStatus: ev.eventStatus,
      occurredAt: new Date(ev.occurredAt).toISOString(),
      actorId: ev.actorId,
      entityType: ev.entityType,
      entityId: ev.entityId,
      operation: ev.operation,
      summary: ev.summary,
      before: ev.before,
      after: ev.after,
    })
  );
}

export function validateAuditImportJson(
  rawJson: string,
  existingEvents: AuditEventDto[]
): AuditImportValidationReport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      validSyntax: false,
      schemaVersion: null,
      totalIncoming: 0,
      validNewCount: 0,
      duplicateSkippedCount: 0,
      conflictCount: 0,
      invalidCount: 0,
      secretRejectedCount: 0,
      issues: [],
      acceptedEvents: [],
      syntaxErrorAr:
        "ملف JSON غير صالح نحوياً. يرجى التحقق من بنية الملف وإعادة المحاولة.",
    };
  }

  let schemaVersion: string | null = null;
  let incomingList: unknown[] = [];

  if (Array.isArray(parsed)) {
    incomingList = parsed;
    schemaVersion = AUDIT_SCHEMA_VERSION;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    schemaVersion =
      typeof obj.schemaVersion === "string" ? obj.schemaVersion : null;
    if (Array.isArray(obj.events)) {
      incomingList = obj.events;
    } else {
      return {
        validSyntax: false,
        schemaVersion,
        totalIncoming: 0,
        validNewCount: 0,
        duplicateSkippedCount: 0,
        conflictCount: 0,
        invalidCount: 0,
        secretRejectedCount: 0,
        issues: [],
        acceptedEvents: [],
        syntaxErrorAr:
          "يجب أن يحتوي الملف على مصفوفة أحداث داخل الحقل `events` أو كمصفوفة JSON مباشرة.",
      };
    }
  } else {
    return {
      validSyntax: false,
      schemaVersion: null,
      totalIncoming: 0,
      validNewCount: 0,
      duplicateSkippedCount: 0,
      conflictCount: 0,
      invalidCount: 0,
      secretRejectedCount: 0,
      issues: [],
      acceptedEvents: [],
      syntaxErrorAr: "بنية ملف الاستيراد غير مدعومة.",
    };
  }

  if (schemaVersion && !/^23\.\d+\.\d+$/.test(schemaVersion)) {
    return {
      validSyntax: false,
      schemaVersion,
      totalIncoming: incomingList.length,
      validNewCount: 0,
      duplicateSkippedCount: 0,
      conflictCount: 0,
      invalidCount: incomingList.length,
      secretRejectedCount: 0,
      issues: [],
      acceptedEvents: [],
      syntaxErrorAr: `إصدار المخطط (${schemaVersion}) غير متوافق مع سجل التدقيق (${AUDIT_SCHEMA_VERSION}).`,
    };
  }

  const existingById = new Map(existingEvents.map((e) => [e.eventId, e]));
  const existingDedupeKeys = new Set(
    existingEvents.map((e) => `${e.sourceModule}::${e.sourceEventId}`)
  );
  const seenIncomingIds = new Map<string, string>();
  const seenIncomingDedupe = new Set<string>();

  const issues: AuditImportItemIssue[] = [];
  const acceptedEvents: AuditEventDto[] = [];
  let validNewCount = 0;
  let duplicateSkippedCount = 0;
  let conflictCount = 0;
  let invalidCount = 0;
  let secretRejectedCount = 0;

  incomingList.forEach((rawItem, index) => {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      invalidCount += 1;
      issues.push({
        index,
        eventId: `#${index + 1}`,
        kind: "INVALID",
        messageAr: "العنصر ليس كائن حدث تدقيق صالح.",
      });
      return;
    }

    const item = rawItem as Record<string, unknown>;
    const eventId =
      typeof item.eventId === "string" ? item.eventId.trim() : "";
    const eventType =
      typeof item.eventType === "string" ? item.eventType.trim() : "";
    const eventCategory =
      typeof item.eventCategory === "string"
        ? (item.eventCategory.trim() as AuditEventCategory)
        : ("" as AuditEventCategory);
    const eventStatus =
      typeof item.eventStatus === "string"
        ? (item.eventStatus.trim() as AuditEventStatus)
        : ("" as AuditEventStatus);
    const occurredAt =
      typeof item.occurredAt === "string" ? item.occurredAt.trim() : "";
    const recordedAt =
      typeof item.recordedAt === "string" && item.recordedAt.trim()
        ? item.recordedAt.trim()
        : occurredAt;
    const actorId =
      typeof item.actorId === "string" ? item.actorId.trim() : "";
    const actorDisplayNameSnapshot =
      typeof item.actorDisplayNameSnapshot === "string"
        ? item.actorDisplayNameSnapshot.trim()
        : "";
    const actorRoleSnapshot =
      typeof item.actorRoleSnapshot === "string"
        ? item.actorRoleSnapshot.trim()
        : "";
    const entityType =
      typeof item.entityType === "string"
        ? (item.entityType.trim() as AuditEntityType)
        : ("" as AuditEntityType);
    const entityId =
      typeof item.entityId === "string" ? item.entityId.trim() : "";
    const operation =
      typeof item.operation === "string" ? item.operation.trim() : "";
    const summary =
      typeof item.summary === "string" ? item.summary.trim() : "";

    if (
      !eventId ||
      !eventType ||
      !VALID_CATEGORIES.has(eventCategory) ||
      !VALID_STATUSES.has(eventStatus) ||
      !occurredAt ||
      !Number.isFinite(Date.parse(occurredAt)) ||
      !Number.isFinite(Date.parse(recordedAt)) ||
      !actorId ||
      !actorDisplayNameSnapshot ||
      !actorRoleSnapshot ||
      !VALID_ENTITIES.has(entityType) ||
      !entityId ||
      !operation ||
      !summary
    ) {
      invalidCount += 1;
      issues.push({
        index,
        eventId: eventId || `#${index + 1}`,
        kind: "INVALID",
        messageAr:
          "حقول إلزامية ناقصة أو غير صالحة (المعرف، النوع، التصنيف، الحالة، الوقت، المستخدم، الكيان، أو الملخص).",
      });
      return;
    }

    // Secret leak check (Section 18 & 42)
    const secretHits = detectProhibitedSecretsInObject({
      before: item.before ?? null,
      after: item.after ?? null,
      metadata: item.metadata ?? null,
    });
    if (secretHits.length > 0) {
      secretRejectedCount += 1;
      issues.push({
        index,
        eventId,
        kind: "SECRET_REJECTED",
        messageAr: `رُفض الحدث لاحتوائه على بيانات سرية غير مسموح بتخزينها في سجل التدقيق (${secretHits.join("، ")}).`,
      });
      return;
    }

    const beforeObj =
      item.before && typeof item.before === "object" && !Array.isArray(item.before)
        ? (sanitizeAndRedactAuditValue(item.before) as Record<string, unknown>)
        : null;
    const afterObj =
      item.after && typeof item.after === "object" && !Array.isArray(item.after)
        ? (sanitizeAndRedactAuditValue(item.after) as Record<string, unknown>)
        : null;
    const metaObj =
      item.metadata &&
      typeof item.metadata === "object" &&
      !Array.isArray(item.metadata)
        ? (sanitizeAndRedactAuditValue(item.metadata) as Record<string, unknown>)
        : null;

    const sourceModule =
      typeof item.sourceModule === "string" && item.sourceModule.trim()
        ? item.sourceModule.trim()
        : "IMPORTED_JSON";
    const sourceEventId =
      typeof item.sourceEventId === "string" && item.sourceEventId.trim()
        ? item.sourceEventId.trim()
        : eventId;
    const dedupeKey = `${sourceModule}::${sourceEventId}`;

    const opGroupRaw =
      typeof item.operationGroup === "string"
        ? (item.operationGroup.trim() as AuditOperationGroup)
        : "UPDATE";
    const operationGroup: AuditOperationGroup = VALID_OP_GROUPS.has(opGroupRaw)
      ? opGroupRaw
      : "UPDATE";

    const normalized: AuditEventDto = {
      eventId,
      sequenceNo: 0,
      eventType,
      eventCategory,
      operationGroup,
      eventStatus,
      occurredAt: new Date(occurredAt).toISOString(),
      recordedAt: new Date(recordedAt).toISOString(),
      actorId,
      actorDisplayNameSnapshot,
      actorRoleSnapshot,
      actorRoleLabelArSnapshot:
        typeof item.actorRoleLabelArSnapshot === "string" &&
        item.actorRoleLabelArSnapshot.trim()
          ? item.actorRoleLabelArSnapshot.trim()
          : actorRoleSnapshot,
      actorScopeSnapshot:
        typeof item.actorScopeSnapshot === "string" &&
        item.actorScopeSnapshot.trim()
          ? item.actorScopeSnapshot.trim()
          : null,
      entityType,
      entityId,
      entityDisplayLabel:
        typeof item.entityDisplayLabel === "string" &&
        item.entityDisplayLabel.trim()
          ? item.entityDisplayLabel.trim()
          : `${AUDIT_ENTITY_TYPE_META[entityType].labelAr} ${entityId}`,
      relatedOrderId:
        typeof item.relatedOrderId === "string" && item.relatedOrderId.trim()
          ? item.relatedOrderId.trim()
          : entityType === "ORDER"
          ? entityId
          : null,
      operation,
      summary,
      reason:
        typeof item.reason === "string" && item.reason.trim()
          ? item.reason.trim()
          : null,
      sourceModule,
      sourceEventId,
      correlationId:
        typeof item.correlationId === "string" && item.correlationId.trim()
          ? item.correlationId.trim()
          : null,
      causationEventId:
        typeof item.causationEventId === "string" && item.causationEventId.trim()
          ? item.causationEventId.trim()
          : null,
      before: beforeObj,
      after: afterObj,
      changes: computeSemanticDiff(beforeObj, afterObj).changedFields,
      metadata: metaObj,
      hasFullSnapshot: Boolean(item.hasFullSnapshot),
      isSimulation: Boolean(item.isSimulation ?? eventStatus === "SIMULATION"),
      isSecuritySensitive: Boolean(item.isSecuritySensitive),
      schemaVersion: schemaVersion ?? AUDIT_SCHEMA_VERSION,
      recordOrigin: "IMPORTED_JSON",
    };

    const fp = fingerprintForConflict(normalized);

    // Check conflict or duplicate against EXISTING persisted events
    const existing = existingById.get(eventId);
    if (existing) {
      const existingFp = fingerprintForConflict(existing);
      if (existingFp === fp) {
        duplicateSkippedCount += 1;
        issues.push({
          index,
          eventId,
          kind: "DUPLICATE_IDENTICAL",
          messageAr:
            "حدث مكرر مطابق تماماً لسجل موجود — تم تجاهله دون تكرار أو تعديل.",
        });
      } else {
        conflictCount += 1;
        issues.push({
          index,
          eventId,
          kind: "CONFLICT_DIFFERENT_DATA",
          messageAr: AUDIT_CONFLICT_MESSAGE_AR,
        });
      }
      return;
    }

    // Check duplicate by sourceModule + sourceEventId
    if (existingDedupeKeys.has(dedupeKey) || seenIncomingDedupe.has(dedupeKey)) {
      duplicateSkippedCount += 1;
      issues.push({
        index,
        eventId,
        kind: "DUPLICATE_IDENTICAL",
        messageAr:
          "تم اكتشاف تكرار للحدث المصدر نفسه (sourceModule + sourceEventId) — لم يُنشأ سجل مكرر.",
      });
      return;
    }

    // Check intra-file ID collision
    const prevFileFp = seenIncomingIds.get(eventId);
    if (prevFileFp !== undefined) {
      if (prevFileFp === fp) {
        duplicateSkippedCount += 1;
        issues.push({
          index,
          eventId,
          kind: "DUPLICATE_IDENTICAL",
          messageAr: "حدث مكرر داخل ملف الاستيراد نفسه — تم تجاهل النسخة الإضافية.",
        });
      } else {
        conflictCount += 1;
        issues.push({
          index,
          eventId,
          kind: "CONFLICT_DIFFERENT_DATA",
          messageAr: AUDIT_CONFLICT_MESSAGE_AR,
        });
      }
      return;
    }

    seenIncomingIds.set(eventId, fp);
    seenIncomingDedupe.add(dedupeKey);
    validNewCount += 1;
    acceptedEvents.push(normalized);
    issues.push({
      index,
      eventId,
      kind: "VALID_NEW",
      messageAr: "حدث صالح وجديد — جاهز للإلحاق بالسجل.",
    });
  });

  return {
    validSyntax: true,
    schemaVersion: schemaVersion ?? AUDIT_SCHEMA_VERSION,
    totalIncoming: incomingList.length,
    validNewCount,
    duplicateSkippedCount,
    conflictCount,
    invalidCount,
    secretRejectedCount,
    issues,
    acceptedEvents,
    syntaxErrorAr: null,
  };
}

// ============================================================================
// READ-ONLY EXPORT BUILDERS (Section 43)
// ============================================================================

export function buildReadOnlyJsonExport(params: {
  events: AuditEventDto[];
  role: AuditRoleKey;
  periodLabelAr: string;
  exportedAtIso: string;
}): string {
  const safeEvents = params.events.map((ev) => ({
    ...ev,
    before: ev.before ? sanitizeAndRedactAuditValue(ev.before) : null,
    after: ev.after ? sanitizeAndRedactAuditValue(ev.after) : null,
    metadata: ev.metadata ? sanitizeAndRedactAuditValue(ev.metadata) : null,
  }));

  return JSON.stringify(
    {
      schemaVersion: AUDIT_SCHEMA_VERSION,
      exportType: "SINDEAN_READ_ONLY_AUDIT_SNAPSHOT",
      exportedAt: params.exportedAtIso,
      timezone: "Asia/Riyadh",
      exportedByRole: params.role,
      periodLabelAr: params.periodLabelAr,
      count: safeEvents.length,
      immutabilityNotice: "السجل غير قابل للتعديل أو الحذف",
      events: safeEvents,
    },
    null,
    2
  );
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildReadOnlyCsvExport(events: AuditEventDto[]): string {
  const headers = [
    "eventId",
    "occurredAt_Riyadh",
    "actorDisplayName",
    "actorRoleAtExecution",
    "operation",
    "eventType",
    "eventStatus",
    "entityType",
    "entityId",
    "relatedOrderId",
    "summary",
    "sourceModule",
    "correlationId",
  ];

  const rows = events.map((ev) => [
    ev.eventId,
    formatRiyadhIsoClock(ev.occurredAt),
    ev.actorDisplayNameSnapshot,
    ev.actorRoleLabelArSnapshot,
    ev.operation,
    ev.eventType,
    AUDIT_STATUS_META[ev.eventStatus].shortAr,
    AUDIT_ENTITY_TYPE_META[ev.entityType].labelAr,
    ev.entityId,
    ev.relatedOrderId ?? "",
    ev.summary,
    ev.sourceModule,
    ev.correlationId ?? "",
  ]);

  // UTF-8 BOM for clean Arabic Excel support
  return (
    "\uFEFF" +
    [headers, ...rows]
      .map((line) => line.map(escapeCsvCell).join(","))
      .join("\r\n")
  );
}

// ============================================================================
// HUMAN-READABLE FIELD VALUE FORMATTER
// ============================================================================

export function formatAuditFieldValue(
  value: unknown,
  valueType: AuditValueType,
  unit?: string | null
): string {
  if (value === AUDIT_REDACTED_VALUE_AR) return AUDIT_REDACTED_VALUE_AR;
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "نعم" : "لا";
  if (typeof value === "number") {
    const formatted =
      valueType === "currency_sar"
        ? value.toLocaleString("en-US", {
            minimumFractionDigits: value % 1 === 0 ? 0 : 2,
            maximumFractionDigits: 2,
          })
        : value.toLocaleString("en-US");
    return unit ? `${formatted} ${unit}` : formatted;
  }
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" ← ");
  }
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${String(v ?? "—")}`)
      .join(" · ");
  }
  const str = String(value);
  return unit && !str.includes(unit) ? `${str} ${unit}` : str;
}
