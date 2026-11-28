"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  MapPin,
  Printer,
  ShieldCheck,
  Truck,
  X,
} from "lucide-react";
import { EXCEPTION_REASON_OPTIONS, PERMIT_STATUS_META } from "@/domain/delivery/config";
import type {
  ComputedDeliveryOrderGate,
  DeliveryExceptionReasonCode,
  DeliveryFleetDriverDto,
  DeliveryPermitDto,
  DeliveryPodPhotoMetadata,
} from "@/domain/delivery/types";
import {
  formatRiyadhDateTimeAr,
  formatSarMinor,
} from "@/domain/payments/engine";

// ============================================================================
// 1. ISSUE DELIVERY PERMIT MODAL (Strict Dual-Gate Verified)
// ============================================================================

interface IssuePermitModalProps {
  gate: ComputedDeliveryOrderGate | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    orderCode: string;
    city: string;
    siteAddress: string;
    recipientContactName: string;
    recipientMobile: string;
    idempotencyKey: string;
  }) => Promise<void>;
}

export function IssuePermitModal({
  gate,
  busy,
  onClose,
  onSubmit,
}: IssuePermitModalProps) {
  const [city, setCity] = useState("");
  const [siteAddress, setSiteAddress] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientMobile, setRecipientMobile] = useState("");
  const [errorAr, setErrorAr] = useState<string | null>(null);
  const idemRef = useRef("");

  useEffect(() => {
    if (!gate) return;
    setCity(gate.candidate.city);
    setSiteAddress(gate.candidate.siteAddress);
    setRecipientName(gate.candidate.customerName);
    setRecipientMobile(gate.candidate.recipientMobile ?? "");
    setErrorAr(null);
    idemRef.current = `PERMIT-${gate.candidate.orderCode}-${Date.now()}`;
  }, [gate]);

  useEffect(() => {
    if (!gate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [gate, onClose]);

  if (!gate) return null;

  const c = gate.candidate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!siteAddress.trim() || !recipientName.trim()) {
      setErrorAr("عنوان الموقع واسم المستلم المخول حقول إلزامية.");
      return;
    }
    setErrorAr(null);
    await onSubmit({
      orderCode: c.orderCode,
      city: city.trim() || c.city,
      siteAddress: siteAddress.trim(),
      recipientContactName: recipientName.trim(),
      recipientMobile: recipientMobile.trim(),
      idempotencyKey: idemRef.current,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="إصدار إذن تسليم موثق"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-emerald-200 bg-emerald-50 px-5 py-3.5 dark:border-emerald-900 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-[#0E6B4E] dark:text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            إصدار إذن تسليم موثق ({c.orderCode})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {/* Verified 4-Gate Summary */}
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100">
            <div className="font-bold">البوابة المزدوجة مستوفاة بالكامل:</div>
            <ul className="mt-1.5 space-y-1 text-[11px]">
              <li>
                ✓ الجاهزية الإنتاجية: <strong>{c.readyDoors} / {c.totalDoors} باباً (100%)</strong>
              </li>
              <li>✓ بوابة الجودة النهائية المستقلة (الشاشة 12): <strong>مجتازة بالكامل</strong></li>
              <li>
                ✓ الرصيد المالي المؤكد (الشاشة 15):{" "}
                <strong dir="ltr" className="font-mono">
                  {formatSarMinor(c.unpaidBalanceMinor)}
                </strong>{" "}
                (مدفوع مؤكد: {formatSarMinor(c.netConfirmedPaidMinor)})
              </li>
            </ul>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">المدينة *</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">جوال المستلم</label>
              <input
                type="text"
                dir="ltr"
                value={recipientMobile}
                onChange={(e) => setRecipientMobile(e.target.value)}
                placeholder="+9665XXXXXXXX"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-bold">اسم المستلم المخول في الموقع *</label>
            <input
              type="text"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              data-testid="issue-recipient-input"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold">عنوان التسليم الميداني *</label>
            <textarea
              rows={2}
              value={siteAddress}
              onChange={(e) => setSiteAddress(e.target.value)}
              data-testid="issue-address-input"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="issue-permit-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
          >
            <FileCheck2 className="h-4 w-4" />
            {busy ? "جارٍ الإصدار..." : "إصدار إذن التسليم"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 2. DISPATCH SHIPMENT MODAL (Assign Driver & Fleet Vehicle)
// ============================================================================

interface DispatchModalProps {
  permit: DeliveryPermitDto | null;
  drivers: DeliveryFleetDriverDto[];
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    permitCode: string;
    driverId: string;
    etaHours: number;
    notesAr: string;
  }) => Promise<void>;
}

export function DispatchModal({
  permit,
  drivers,
  busy,
  onClose,
  onSubmit,
}: DispatchModalProps) {
  const [driverId, setDriverId] = useState(drivers[0]?.driverId ?? "");
  const [etaHours, setEtaHours] = useState("4");
  const [notesAr, setNotesAr] = useState("");

  useEffect(() => {
    if (!permit) return;
    setDriverId(drivers[0]?.driverId ?? "");
    setEtaHours("4");
    setNotesAr("");
  }, [permit, drivers]);

  useEffect(() => {
    if (!permit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [permit, onClose]);

  if (!permit) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="إطلاق الشحنة وتعيين السائق"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onSubmit({
            permitCode: permit.permitCode,
            driverId,
            etaHours: Number(etaHours) || 4,
            notesAr: notesAr.trim(),
          });
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-sky-200 bg-sky-50 px-5 py-3.5 dark:border-sky-900 dark:bg-sky-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-sky-950 dark:text-sky-200">
            <Truck className="h-4 w-4" />
            جدولة وإطلاق الشحنة ({permit.permitCode})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 text-emerald-950">
            تم مسح والتحقق من تحميل جميع الوحدات:{" "}
            <strong dir="ltr" className="font-mono">
              {permit.scannedDoorCodes.length} / {permit.doorCodes.length}
            </strong>{" "}
            باباً للطلب{" "}
            <strong dir="ltr" className="font-mono">
              {permit.orderCode}
            </strong>
            .
          </div>

          <div>
            <label className="mb-1 block font-bold">السائق والشاحنة *</label>
            <select
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              data-testid="dispatch-driver-select"
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
            >
              {drivers.map((d) => (
                <option key={d.driverId} value={d.driverId}>
                  {d.fullName} — {d.vehicleModelAr} ({d.vehiclePlate}) · {d.regionAr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-bold">الوقت المتوقع للوصول (ساعات)</label>
            <input
              type="number"
              min={1}
              max={72}
              dir="ltr"
              value={etaHours}
              onChange={(e) => setEtaHours(e.target.value)}
              className="w-32 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs font-bold dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          <div>
            <label className="mb-1 block font-bold">تعليمات الشحن والتنزيل (اختياري)</label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="الاتصال بالمهندس قبل الوصول بـ 30 دقيقة..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="dispatch-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
          >
            <Truck className="h-4 w-4" />
            {busy ? "جارٍ الإطلاق..." : "تأكيد انطلاق الشاحنة"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 3. COMPLETE FIELD HANDOVER & DIGITAL SIGNATURE MODAL (Sets delivered = true!)
// ============================================================================

interface HandoverModalProps {
  permit: DeliveryPermitDto | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    permitCode: string;
    handoverRecipientName: string;
    handoverRecipientMobile: string;
    handoverRecipientIdLast4: string;
    handoverSignatureName: string;
    handoverConditionOk: boolean;
    handoverNotesAr: string;
    podPhotoMetadata: DeliveryPodPhotoMetadata | null;
  }) => Promise<void>;
}

export function HandoverModal({
  permit,
  busy,
  onClose,
  onSubmit,
}: HandoverModalProps) {
  const [recipientName, setRecipientName] = useState("");
  const [recipientMobile, setRecipientMobile] = useState("");
  const [idLast4, setIdLast4] = useState("");
  const [signatureName, setSignatureName] = useState("");
  const [conditionOk, setConditionOk] = useState(true);
  const [notesAr, setNotesAr] = useState("");
  const [podPhoto, setPodPhoto] = useState<DeliveryPodPhotoMetadata | null>(null);
  const [errorAr, setErrorAr] = useState<string | null>(null);

  useEffect(() => {
    if (!permit) return;
    setRecipientName(permit.recipientContactName);
    setRecipientMobile(permit.recipientMobile ?? "");
    setIdLast4("");
    setSignatureName("");
    setConditionOk(true);
    setNotesAr("");
    setPodPhoto(null);
    setErrorAr(null);
  }, [permit]);

  useEffect(() => {
    if (!permit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [permit, onClose]);

  if (!permit) return null;

  const handlePodUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setPodPhoto(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : null;
      setPodPhoto({
        hasFile: Boolean(dataUrl),
        fileName: file.name,
        mimeType: file.type || "image/jpeg",
        sizeBytes: file.size,
        dataUrl,
        capturedAt: new Date().toISOString(),
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientName.trim() || !recipientMobile.trim() || !signatureName.trim()) {
      setErrorAr("اسم المستلم الفعلي، رقم الجوال، وتوقيع الاستلام الرقمي حقول إلزامية.");
      return;
    }
    setErrorAr(null);
    await onSubmit({
      permitCode: permit.permitCode,
      handoverRecipientName: recipientName.trim(),
      handoverRecipientMobile: recipientMobile.trim(),
      handoverRecipientIdLast4: idLast4.trim(),
      handoverSignatureName: signatureName.trim(),
      handoverConditionOk: conditionOk,
      handoverNotesAr: notesAr.trim(),
      podPhotoMetadata: podPhoto,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="توثيق التسليم الميداني وتوقيع المستلم"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-teal-200 bg-teal-50 px-5 py-3.5 dark:border-teal-900 dark:bg-teal-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-teal-950 dark:text-teal-200">
            <ClipboardCheck className="h-4 w-4" />
            توثيق التسليم الميداني وتوقيع الاستلام ({permit.orderCode})
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="rounded-lg p-1 text-[#5C534B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-5 text-xs">
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3 text-teal-950 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-100">
            عند اعتماد التسليم الميداني سيتم: (1) إغلاق إذن التسليم{" "}
            <strong dir="ltr" className="font-mono">{permit.permitCode}</strong>، (2) تحديث{" "}
            <strong>{permit.totalDoors} أبواب</strong> إلى حالة <code>delivered = true</code> وإخراجها تلقائياً من لوحة الإنتاج النشطة، (3) تفعيل شهادة الضمان المصنعي.
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">اسم المستلم الفعلي بالموقع *</label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                data-testid="handover-recipient-name"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">رقم جوال المستلم *</label>
              <input
                type="text"
                dir="ltr"
                value={recipientMobile}
                onChange={(e) => setRecipientMobile(e.target.value)}
                data-testid="handover-recipient-mobile"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold">آخر 4 أرقام من الهوية (اختياري)</label>
              <input
                type="text"
                maxLength={4}
                dir="ltr"
                value={idLast4}
                onChange={(e) => setIdLast4(e.target.value)}
                placeholder="4812"
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 font-mono text-xs dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold">التوقيع الرقمي للمستلم (الاسم الكامل) *</label>
              <input
                type="text"
                value={signatureName}
                onChange={(e) => setSignatureName(e.target.value)}
                data-testid="handover-signature-input"
                placeholder="اكتب اسم المستلم لتوثيق الاستلام..."
                className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-bold dark:border-stone-700 dark:bg-stone-950"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3 font-semibold dark:border-stone-800 dark:bg-stone-950">
            <input
              type="checkbox"
              checked={conditionOk}
              onChange={(e) => setConditionOk(e.target.checked)}
              className="h-4 w-4 accent-[#0E6B4E]"
            />
            <span>أؤكد سلامة التغليف واكتمال عدد الأبواب ({permit.totalDoors}) والملحقات دون أضرار ظاهرة.</span>
          </label>

          <div>
            <label className="mb-1 block font-bold">صورة إثبات الاستلام POD (اختياري)</label>
            <input
              type="file"
              accept="image/*"
              onChange={handlePodUpload}
              className="w-full rounded-xl border border-dashed border-[#D6C8B8] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
            {podPhoto?.hasFile && (
              <p className="mt-1 text-[11px] font-semibold text-emerald-800">
                تم إرفاق صورة POD: {podPhoto.fileName}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block font-bold">ملاحظات التسليم الميداني</label>
            <textarea
              rows={2}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="تم التنزيل في الطابق الأرضي ومطابقة جميع الأرقام التسلسلية..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>

          {errorAr && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {errorAr}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            data-testid="handover-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B553E] disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy ? "جارٍ الاعتماد..." : "اعتماد التسليم وإخراج الأبواب"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 4. REPORT FIELD EXCEPTION MODAL
// ============================================================================

interface ExceptionModalProps {
  permit: DeliveryPermitDto | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (params: {
    permitCode: string;
    reasonCode: DeliveryExceptionReasonCode;
    notesAr: string;
  }) => Promise<void>;
}

export function ExceptionModal({
  permit,
  busy,
  onClose,
  onSubmit,
}: ExceptionModalProps) {
  const [reasonCode, setReasonCode] =
    useState<DeliveryExceptionReasonCode>("SITE_NOT_READY");
  const [notesAr, setNotesAr] = useState("");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!permit) return;
    setReasonCode("SITE_NOT_READY");
    setNotesAr("");
    setErr(null);
  }, [permit]);

  useEffect(() => {
    if (!permit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [permit, onClose]);

  if (!permit) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="الإبلاغ عن عائق تسليم ميداني"
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (notesAr.trim().length < 4) {
            setErr("يرجى كتابة وصف واضح للعائق الميداني.");
            return;
          }
          setErr(null);
          await onSubmit({
            permitCode: permit.permitCode,
            reasonCode,
            notesAr: notesAr.trim(),
          });
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl dark:border-stone-800 dark:bg-stone-900 dark:text-stone-100"
      >
        <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-5 py-3.5 dark:border-rose-900 dark:bg-rose-950/40">
          <div className="flex items-center gap-2 text-sm font-bold text-rose-900 dark:text-rose-200">
            <AlertTriangle className="h-4 w-4" />
            تسجيل عائق ميداني ({permit.permitCode})
          </div>
          <button type="button" onClick={onClose} aria-label="إغلاق">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-xs">
          <div>
            <label className="mb-1 block font-bold">سبب تعليق التسليم *</label>
            <select
              value={reasonCode}
              onChange={(e) =>
                setReasonCode(e.target.value as DeliveryExceptionReasonCode)
              }
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs font-semibold dark:border-stone-700 dark:bg-stone-950"
            >
              {EXCEPTION_REASON_OPTIONS.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.labelAr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold">تفاصيل العائق الميداني *</label>
            <textarea
              rows={3}
              value={notesAr}
              onChange={(e) => setNotesAr(e.target.value)}
              placeholder="اذكر تفاصيل الوضع بالموقع والتنسيق المقترح لإعادة الجدولة..."
              className="w-full rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] px-3 py-2 text-xs dark:border-stone-700 dark:bg-stone-950"
            />
          </div>
          {err && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 font-bold text-rose-800">
              {err}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3 dark:border-stone-800 dark:bg-stone-950">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E3D9CB] bg-white px-4 py-2 text-xs font-bold text-[#5C534B]"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
          >
            تأكيد تسجيل العائق
          </button>
        </div>
      </form>
    </div>
  );
}

// ============================================================================
// 5. PRINTABLE A4 DELIVERY PERMIT & HANDOVER CERTIFICATE (REAL SCANNABLE QR!)
// ============================================================================

interface PrintablePermitModalProps {
  permit: DeliveryPermitDto | null;
  onClose: () => void;
}

export function PrintablePermitModal({
  permit,
  onClose,
}: PrintablePermitModalProps) {
  useEffect(() => {
    if (!permit) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [permit, onClose]);

  if (!permit) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`طباعة إذن التسليم ${permit.permitCode}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E3D9CB] bg-white text-[#171412] shadow-2xl"
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E3D9CB] bg-[#FAF8F5] px-5 py-3">
          <div className="flex items-center gap-2 text-sm font-bold">
            <FileCheck2 className="h-4 w-4 text-[#0E6B4E]" />
            معاينة إذن التسليم ومحضر الاستلام ({permit.permitCode})
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/documents?orderId=${permit.orderCode}&doc=account_statement`}
              className="inline-flex items-center gap-1 rounded-xl border border-[#E3D9CB] bg-white px-3 py-1.5 text-xs font-bold hover:bg-stone-100"
            >
              مركز المستندات (09)
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B553E]"
            >
              <Printer className="h-3.5 w-3.5" />
              طباعة A4
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="rounded-lg border border-[#E3D9CB] p-1.5"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="sindean-print-a4 flex-1 space-y-5 overflow-y-auto p-6 text-xs">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#171412] pb-4">
            <div>
              <div className="font-display text-lg font-extrabold">
                مصنع سنديان لأبواب WPC — الرياض
              </div>
              <div className="text-xs font-bold text-[#0E6B4E]">
                إذن تسليم رسمي ومحضر استلام ميداني (Delivery Permit & POD)
              </div>
              <div className="mt-1 text-[11px] text-[#5C534B]">
                حالة الإذن: <strong>{PERMIT_STATUS_META[permit.status].labelAr}</strong>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-left">
                <div dir="ltr" className="font-mono text-sm font-extrabold">
                  {permit.permitCode}
                </div>
                <div dir="ltr" className="font-mono text-xs text-[#0E6B4E]">
                  {permit.orderCode}
                </div>
                <div className="text-[11px] text-[#5C534B]">
                  الإصدار: {formatRiyadhDateTimeAr(permit.issuedAt)}
                </div>
              </div>
              {permit.qrSvg && (
                <div
                  className="h-20 w-20 shrink-0 rounded-lg border border-[#171412] bg-white p-1"
                  dangerouslySetInnerHTML={{ __html: permit.qrSvg }}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
              <div className="text-[10px] text-[#5C534B]">العميل</div>
              <div className="mt-0.5 font-bold">{permit.customerName}</div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
              <div className="text-[10px] text-[#5C534B]">الجهة الملزمة بالسداد</div>
              <div className="mt-0.5 font-bold">{permit.billingPartyName}</div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[10px] text-emerald-800">حالة السداد عند الإصدار</div>
              <div className="mt-0.5 font-bold text-emerald-900">
                مسدد بالكامل (0.00 ر.س متبقٍ)
              </div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
              <div className="text-[10px] text-[#5C534B]">الشحنة والسائق</div>
              <div className="mt-0.5 font-bold">
                {permit.driverName ?? "قيد التعيين"}{" "}
                {permit.vehiclePlate ? `(${permit.vehiclePlate})` : ""}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-[#E3D9CB] bg-[#FAF8F5] p-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#B87A3D]" />
            <div>
              <strong>موقع التسليم ({permit.city}):</strong> {permit.siteAddress} · المستلم:{" "}
              <strong>{permit.recipientContactName}</strong>{" "}
              {permit.recipientMobile && (
                <span dir="ltr" className="font-mono">
                  ({permit.recipientMobile})
                </span>
              )}
            </div>
          </div>

          <div>
            <h4 className="mb-2 font-bold">
              قائمة وحدات الأبواب المشمولة في إذن التسليم ({permit.doorCodes.length} باباً)
            </h4>
            <div className="flex flex-wrap gap-2">
              {permit.doorCodes.map((code) => {
                const loaded = permit.scannedDoorCodes.includes(code);
                return (
                  <span
                    key={code}
                    dir="ltr"
                    className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
                      loaded
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                        : "border-stone-300 bg-stone-50 text-stone-700"
                    }`}
                  >
                    {code} {loaded ? "✓" : ""}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Signature Block */}
          <div className="grid grid-cols-1 gap-4 border-t border-[#E3D9CB] pt-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E3D9CB] p-3">
              <div className="text-[10px] text-[#5C534B]">مُصدر إذن التسليم</div>
              <div className="mt-1 font-bold">{permit.issuedBy}</div>
              <div className="text-[10px] text-[#5C534B]">{permit.issuedByRole}</div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] p-3">
              <div className="text-[10px] text-[#5C534B]">سائق التوصيل</div>
              <div className="mt-1 font-bold">{permit.driverName ?? "—"}</div>
              <div className="text-[10px] text-[#5C534B]">
                {permit.dispatchedAt
                  ? `انطلق: ${formatRiyadhDateTimeAr(permit.dispatchedAt)}`
                  : "بانتظار الانطلاق"}
              </div>
            </div>
            <div className="rounded-xl border border-[#E3D9CB] p-3">
              <div className="text-[10px] text-[#5C534B]">توقيع المستلم الميداني</div>
              <div className="mt-1 font-bold text-[#0E6B4E]">
                {permit.handoverSignatureName ?? "بانتظار التوقيع بالموقع"}
              </div>
              <div className="text-[10px] text-[#5C534B]">
                {permit.deliveredAt
                  ? `استُلم: ${formatRiyadhDateTimeAr(permit.deliveredAt)}`
                  : "—"}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
