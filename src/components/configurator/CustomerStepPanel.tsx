"use client";

import React, { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  MapPin,
  Phone,
  Plus,
  Search,
  UserCheck,
  UserPlus,
  ArrowLeft,
} from "lucide-react";
import { isValidSaudiMobile } from "@/domain/cpq/validator";
import type { CpqCustomer } from "@/domain/cpq/types";

interface CustomerStepPanelProps {
  customers: CpqCustomer[];
  selectedCustomer: CpqCustomer | null;
  onSelectCustomer: (customer: CpqCustomer) => void;
  onCreateCustomer: (input: {
    name: string;
    mobile: string;
    city: string;
    address: string;
    segment: "contractor" | "distributor" | "homeowner";
  }) => Promise<CpqCustomer>;
  onProceedToDoors: () => void;
}

const SAUDI_CITIES = [
  "الرياض",
  "جدة",
  "الدمام",
  "الخبر",
  "مكة المكرمة",
  "المدينة المنورة",
  "بريدة",
  "أبها",
  "تبوك",
];

export function CustomerStepPanel({
  customers,
  selectedCustomer,
  onSelectCustomer,
  onCreateCustomer,
  onProceedToDoors,
}: CustomerStepPanelProps) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [search, setSearch] = useState("");

  // New Customer Form State
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [city, setCity] = useState("الرياض");
  const [address, setAddress] = useState("");
  const [segment, setSegment] = useState<"contractor" | "distributor" | "homeowner">("contractor");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        (c.customerCode ?? "").toLowerCase().includes(q)
    );
  }, [customers, search]);

  async function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    if (name.trim().length < 2) {
      setFormError("يرجى إدخال اسم العميل أو المنشأة (حرفان على الأقل).");
      return;
    }
    if (!isValidSaudiMobile(mobile)) {
      setFormError("رقم الجوال السعودي غير صالح. استخدم الصيغة 05XXXXXXXX أو +9665XXXXXXXX.");
      return;
    }
    if (city.trim().length < 2) {
      setFormError("يرجى تحديد المدينة.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await onCreateCustomer({
        name: name.trim(),
        mobile: mobile.trim(),
        city: city.trim(),
        address: address.trim() || city.trim(),
        segment,
      });
      onSelectCustomer(created);
      setSuccessMsg(`تم حفظ العميل «${created.name}» في دليل العملاء وربطه بمسودة الطلب.`);
      setName("");
      setMobile("");
      setAddress("");
      setTimeout(() => {
        onProceedToDoors();
      }, 450);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "تعذر حفظ بيانات العميل.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="rounded-2xl border border-[#E5DDD0] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE9DF] pb-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#B87A3D]/12 px-2.5 py-0.5 text-[11px] font-bold text-[#8F5924]">
              الخطوة 1 من 4
            </span>
            <h2 className="mt-1 text-xl font-black text-[#161311]">بيانات العميل</h2>
            <p className="mt-0.5 text-xs text-[#6E6256]">
              اختر عميلاً مسجلاً من دليل مصنع سنديان أو أضف عميلاً جديداً لربطه بمسودة الطلب الحالية.
            </p>
          </div>

          <div className="inline-flex rounded-xl bg-[#F3EFE8] p-1">
            <button
              type="button"
              onClick={() => setMode("existing")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                mode === "existing"
                  ? "bg-[#161311] text-white shadow-xs"
                  : "text-[#574D43] hover:text-[#161311]"
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              <span>عميل موجود ({customers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-extrabold transition ${
                mode === "new"
                  ? "bg-[#161311] text-white shadow-xs"
                  : "text-[#574D43] hover:text-[#161311]"
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>إضافة عميل جديد</span>
            </button>
          </div>
        </div>

        {/* Selected Customer Summary Banner */}
        {selectedCustomer && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0E6B4E]" />
              <div>
                <div className="text-xs font-bold text-emerald-900">العميل المحدد للطلب:</div>
                <div className="text-sm font-black text-[#161311]">{selectedCustomer.name}</div>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-[#4A4138]">
                  <span dir="ltr" className="font-mono font-semibold">
                    {selectedCustomer.mobile}
                  </span>
                  <span>• {selectedCustomer.city}</span>
                  {selectedCustomer.address && <span>• {selectedCustomer.address}</span>}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onProceedToDoors}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E6B4E] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#0A553E]"
            >
              <span>المتابعة إلى تكوين الأبواب</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        )}

        {mode === "existing" ? (
          <div className="mt-4 space-y-3">
            {/* Search Box */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[#8A7E71]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث بالاسم أو رقم الجوال أو المدينة (مثال: الريان، جدة، 050)..."
                className="w-full rounded-xl border border-[#D8CEC0] bg-[#FAF8F4] py-2.5 pr-10 pl-3.5 text-sm text-[#161311] focus:border-[#B87A3D] focus:bg-white focus:outline-none"
              />
            </div>

            {/* Customer Directory Grid */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {filteredCustomers.map((cust) => {
                const isSelected = selectedCustomer?.id === cust.id;
                return (
                  <button
                    key={cust.id}
                    type="button"
                    onClick={() => onSelectCustomer(cust)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-right transition ${
                      isSelected
                        ? "border-[#0E6B4E] bg-emerald-50/50 ring-1 ring-[#0E6B4E]"
                        : "border-[#E5DDD0] bg-white hover:border-[#B87A3D] hover:bg-[#FBF8F2]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[#161311]">
                        <Building2 className="h-4 w-4 text-[#B87A3D]" />
                        {cust.name}
                      </span>
                      {cust.customerCode && (
                        <span
                          dir="ltr"
                          className="rounded-md bg-[#F3EFE8] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#574D43]"
                        >
                          {cust.customerCode}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#574D43]">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="h-3.5 w-3.5 text-[#8A7E71]" />
                        <span dir="ltr" className="font-mono font-semibold">
                          {cust.mobile}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#8A7E71]" />
                        <span>{cust.city}</span>
                      </span>
                    </div>
                    {cust.address && (
                      <p className="mt-1 line-clamp-1 text-[11px] text-[#7A6E62]">
                        {cust.address}
                      </p>
                    )}
                  </button>
                );
              })}

              {filteredCustomers.length === 0 && (
                <div className="col-span-full rounded-xl border border-dashed border-[#D8CEC0] bg-[#FAF8F4] p-6 text-center text-xs text-[#6E6256]">
                  لا توجد نتائج مطابقة للبحث «{search}». يمكنك إضافة العميل مباشرة من تبويب «إضافة
                  عميل جديد».
                </div>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleAddCustomer} className="mt-4 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="new-cust-name" className="block text-xs font-extrabold text-[#161311]">
                  اسم العميل / المنشأة *
                </label>
                <input
                  id="new-cust-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: شركة دار العمران للمقاولات"
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3.5 py-2.5 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-cust-mobile" className="block text-xs font-extrabold text-[#161311]">
                  رقم الجوال السعودي *
                </label>
                <input
                  id="new-cust-mobile"
                  type="tel"
                  inputMode="tel"
                  dir="ltr"
                  required
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="05XXXXXXXX"
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3.5 py-2.5 font-mono text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="new-cust-city" className="block text-xs font-extrabold text-[#161311]">
                  المدينة *
                </label>
                <select
                  id="new-cust-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] bg-white px-3.5 py-2.5 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                >
                  {SAUDI_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="new-cust-segment" className="block text-xs font-extrabold text-[#161311]">
                  فئة العميل
                </label>
                <select
                  id="new-cust-segment"
                  value={segment}
                  onChange={(e) =>
                    setSegment(e.target.value as "contractor" | "distributor" | "homeowner")
                  }
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] bg-white px-3.5 py-2.5 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                >
                  <option value="contractor">مقاول / مشروع</option>
                  <option value="distributor">موزع / معرض</option>
                  <option value="homeowner">عميل أفراد / فيلا</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="new-cust-address" className="block text-xs font-extrabold text-[#161311]">
                  العنوان التفصيلي / موقع المشروع
                </label>
                <input
                  id="new-cust-address"
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="الحي، الشارع، رقم المبنى أو المشروع..."
                  className="mt-1 w-full rounded-xl border border-[#D8CEC0] px-3.5 py-2.5 text-sm text-[#161311] focus:border-[#B87A3D] focus:outline-none"
                />
              </div>
            </div>

            {formError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
                {formError}
              </div>
            )}

            {successMsg && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                {successMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFE9DF] pt-3">
              <p className="text-[11px] text-[#7A6E62]">
                يُحفظ العميل في دليل العملاء التجاري لربطه بالطلب (ولا يُنشئ حساب دخول مستقل للعميل).
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#161311] px-5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-[#2C2621] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{submitting ? "جارٍ الحفظ..." : "حفظ العميل والمتابعة للأبواب"}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
