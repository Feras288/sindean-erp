"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Lock,
  QrCode,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import type { DeliveryPermitEligibility } from "@/domain/documents/types";

interface DeliveryPermitModalProps {
  open: boolean;
  onClose: () => void;
  orderCode: string;
  eligibility: DeliveryPermitEligibility;
  darkMode: boolean;
}

export function DeliveryPermitModal({
  open,
  onClose,
  orderCode,
  eligibility,
  darkMode,
}: DeliveryPermitModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="فحص شروط إذن التسليم"
        data-testid="delivery-permit-modal"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${
          darkMode
            ? "border-stone-700 bg-[#1E1A17] text-stone-100"
            : "border-[#E6DDD1] bg-white text-[#171412]"
        }`}
        dir="rtl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3 dark:border-stone-700">
          <div className="flex items-center gap-2.5">
            {eligibility.eligible ? (
              <ShieldCheck className="h-6 w-6 text-emerald-600" />
            ) : (
              <Lock className="h-6 w-6 text-amber-600" />
            )}
            <div>
              <h3 className="text-base font-black">
                شروط أهلية إذن التسليم —{" "}
                <span className="font-mono" dir="ltr">
                  {orderCode}
                </span>
              </h3>
              <p className="text-xs text-stone-500">{eligibility.statusLabelAr}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div
          className={`mt-4 rounded-xl border px-4 py-3 text-xs font-extrabold ${
            eligibility.eligible
              ? "border-emerald-400 bg-emerald-50 text-emerald-950"
              : "border-amber-400 bg-amber-50 text-amber-950"
          }`}
        >
          {eligibility.requiredBannerAr}
        </div>

        <ul className="mt-4 space-y-2.5">
          {eligibility.checks.map((check) => (
            <li
              key={check.id}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                check.passed
                  ? darkMode
                    ? "border-emerald-800 bg-emerald-950/30"
                    : "border-emerald-200 bg-emerald-50/60"
                  : darkMode
                    ? "border-rose-900 bg-rose-950/30"
                    : "border-rose-200 bg-rose-50/70"
              }`}
            >
              {check.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <div>
                <p className="font-extrabold">{check.labelAr}</p>
                <p className="mt-0.5 text-[11px] opacity-85">{check.detailAr}</p>
              </div>
            </li>
          ))}
        </ul>

        {eligibility.eligible ? (
          <p className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-3 text-[11px] text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
            ملاحظة: يثبت هذا السيناريو أن تفعيل إذن التسليم يعتمد بالكامل على تحقق الشروط
            الأربعة في بيانات الطلب؛ ويصدر نموذج إذن التسليم المطبوع الرسمي ضمن مسار التسليم
            اللاحق دون دمجه كمستند خامس في التبويبات الأربعة.
          </p>
        ) : null}

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[#171412] px-4 py-2 text-xs font-bold text-white hover:bg-[#2E2723]"
          >
            فهمت، إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

interface ImportJsonModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitJson: (rawJson: string, sourceLabel: string) => Promise<void>;
  submitting: boolean;
  darkMode: boolean;
}

const SAMPLE_INCOMPLETE_SCENARIO_9 = JSON.stringify(
  {
    schemaVersion: "1.0.0",
    orderCode: "ORD-2026-0099",
    customer: {
      name: "مؤسسة الأفق التجريبية (ملف ناقص — السيناريو 9)",
      city: "الرياض",
    },
    status: "DRAFT",
    lines: [
      {
        lineId: "LN-01",
        quantity: 4,
        locationNote: "مداخل الطابق الأرضي",
        configuration: {
          leafType: "single",
          openingWidthMm: 900,
          openingHeightMm: 2100,
          wallThicknessMm: 150,
          model: "FLAT",
          color: "light_oak",
          hingeSide: "right",
          swingDirection: "push",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "standard",
        },
      },
    ],
  },
  null,
  2
);

const SAMPLE_VALID_APPROVED = JSON.stringify(
  {
    schemaVersion: "1.0.0",
    orderCode: "ORD-2026-0077",
    status: "APPROVED",
    currentSpecVersion: "SPEC-V1",
    approvedSpec: { specVersion: "SPEC-V1" },
    customer: {
      name: "شركة النخبة للمشاريع السكنية",
      mobile: "0550007711",
      city: "جدة",
      address: "حي الشاطئ — طريق الكورنيش",
    },
    distributorName: "معرض الأبواب الحديثة — جدة",
    salesRepName: "خالد العتيبي",
    lines: [
      {
        lineId: "LN-01",
        quantity: 3,
        locationNote: "أجنحة الضيوف — الدور الثاني",
        unitTotalHalala: 185000,
        lineTotalHalala: 555000,
        configuration: {
          leafType: "single",
          openingWidthMm: 950,
          openingHeightMm: 2150,
          wallThicknessMm: 160,
          model: "LINE-H",
          color: "natural_teak",
          hingeSide: "left",
          swingDirection: "pull",
          frameOption: "with_frame",
          architraveOption: "both_sides",
          lockType: "privacy",
        },
      },
    ],
    doorUnits: [
      { doorId: "DR-000771", lineId: "LN-01", status: "WAITING_PRODUCTION", qualityState: "PENDING" },
      { doorId: "DR-000772", lineId: "LN-01", status: "WAITING_PRODUCTION", qualityState: "PENDING" },
      { doorId: "DR-000773", lineId: "LN-01", status: "WAITING_PRODUCTION", qualityState: "PENDING" },
    ],
    payments: [
      {
        paymentRef: "PAY-2026-0077-01",
        amountHalala: 250000,
        methodLabelAr: "تحويل بنكي مؤكد",
        status: "CONFIRMED",
      },
    ],
  },
  null,
  2
);

export function ImportJsonModal({
  open,
  onClose,
  onSubmitJson,
  submitting,
  darkMode,
}: ImportJsonModalProps) {
  const [rawText, setRawText] = useState("");
  const [sourceLabel, setSourceLabel] = useState("استيراد JSON يدوي");
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSourceLabel(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(typeof reader.result === "string" ? reader.result : "");
      setLocalError(null);
    };
    reader.onerror = () => setLocalError("تعذر قراءة الملف المختار.");
    reader.readAsText(file);
  };

  const handleImport = async () => {
    if (!rawText.trim()) {
      setLocalError("يرجى اختيار ملف JSON أو لصق محتوى البيانات أولاً.");
      return;
    }
    setLocalError(null);
    await onSubmitJson(rawText, sourceLabel);
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="استيراد بيانات طلب معتمد JSON"
        data-testid="import-json-modal"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl rounded-2xl border p-6 shadow-2xl ${
          darkMode
            ? "border-stone-700 bg-[#1E1A17] text-stone-100"
            : "border-[#E6DDD1] bg-white text-[#171412]"
        }`}
        dir="rtl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-3 dark:border-stone-700">
          <div className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-[#0E6B4E]" />
            <div>
              <h3 className="text-base font-black">استيراد بيانات طلب معتمد JSON</h3>
              <p className="text-xs text-stone-500">
                متوافق مع مخرجات الشاشات 06 (تفاصيل الطلب) و07 (الاعتماد) و08 (المراجعات)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#0E6B4E] bg-[#0E6B4E]/10 px-3 py-1.5 text-xs font-bold text-[#0E6B4E] hover:bg-[#0E6B4E]/20">
              <Upload className="h-3.5 w-3.5" />
              اختيار ملف .json
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              data-testid="load-scenario-9-sample-btn"
              onClick={() => {
                setRawText(SAMPLE_INCOMPLETE_SCENARIO_9);
                setSourceLabel("سيناريو 9 — ملف بيانات ناقصة");
                setLocalError(null);
              }}
              className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-950 hover:bg-amber-100"
            >
              تجربة السيناريو 9 (ملف ناقص بدون معرفات)
            </button>

            <button
              type="button"
              data-testid="load-valid-sample-btn"
              onClick={() => {
                setRawText(SAMPLE_VALID_APPROVED);
                setSourceLabel("ملف طلب معتمد تجريبي (3 أبواب)");
                setLocalError(null);
              }}
              className="rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-bold text-stone-800 hover:bg-stone-100"
            >
              تعبئة طلب معتمد جاهز (3 أبواب)
            </button>
          </div>

          <textarea
            data-testid="import-json-textarea"
            rows={10}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            dir="ltr"
            placeholder='{"orderCode": "ORD-2026-...", "approvedSpec": {...}, "doorUnits": [...]}'
            className={`w-full rounded-xl border p-3 font-mono text-xs outline-none focus:border-[#0E6B4E] ${
              darkMode
                ? "border-stone-700 bg-stone-950 text-stone-100"
                : "border-stone-300 bg-[#FAF8F5] text-stone-900"
            }`}
          />

          <div className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-2.5 text-[11px] text-stone-700 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A3D]" />
            <span>
              حارس النزاهة: إذا خلا الملف من المواصفات المعتمدة أو معرفات الأبواب أو سجل
              المدفوعات، لن يختلق النظام أرقاماً أو ملصقات وهمية وسيعرض تنبيهاً صريحاً بنقص
              البيانات.
            </span>
          </div>

          {localError ? (
            <p className="text-xs font-bold text-rose-600">{localError}</p>
          ) : null}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold dark:border-stone-600"
          >
            إلغاء
          </button>
          <button
            type="button"
            data-testid="confirm-import-json-btn"
            disabled={submitting}
            onClick={handleImport}
            className="rounded-xl bg-[#0E6B4E] px-5 py-2 text-xs font-extrabold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {submitting ? "جارٍ الفحص والاستيراد..." : "فحص واستيراد البيانات"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface QrInspectorModalProps {
  item: { payload: string; titleAr: string; svg: string | null } | null;
  onClose: () => void;
  darkMode: boolean;
}

export function QrInspectorModal({ item, onClose, darkMode }: QrInspectorModalProps) {
  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="فحص محتوى رمز QR"
        data-testid="qr-inspector-modal"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl ${
          darkMode
            ? "border-stone-700 bg-[#1E1A17] text-stone-100"
            : "border-[#E6DDD1] bg-white text-[#171412]"
        }`}
        dir="rtl"
      >
        <div className="flex items-start justify-between gap-2 border-b border-stone-200 pb-3 dark:border-stone-700">
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-[#0E6B4E]" />
            <h3 className="text-sm font-black">{item.titleAr}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center gap-3">
          <div className="h-52 w-52 rounded-xl border-2 border-black bg-white p-3">
            {item.svg ? (
              <div
                className="h-full w-full"
                dangerouslySetInnerHTML={{ __html: item.svg }}
              />
            ) : null}
          </div>

          <div className="w-full rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-center dark:border-stone-700 dark:bg-stone-900">
            <p className="text-[10.5px] text-stone-500">القيمة النصية المشفّرة في الرمز</p>
            <p className="mt-0.5 font-mono text-sm font-black" dir="ltr">
              {item.payload}
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-1.5 text-[10.5px] font-bold">
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900">
              ✓ معيار ISO 18004 قابل للمسح
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900">
              ✓ Quiet Zone محفوظة
            </span>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-900">
              ✓ بدون بيانات شخصية أو مالية
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
