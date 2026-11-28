"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Lock,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
} from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  DOCUMENT_ROLE_META,
  DOCUMENT_TAB_META,
  LABEL_SIZE_PRESETS,
} from "@/domain/documents/config";
import type {
  DocumentApprovedSnapshot,
  DocumentOrderDto,
  DocumentPrintLogDto,
  DocumentRoleKey,
  DocumentTabKey,
  LabelPrintMode,
  LabelPrintPlan,
  LabelSizeKey,
} from "@/domain/documents/types";

interface DocumentsSettingsSidebarProps {
  darkMode: boolean;
  activeRole: DocumentRoleKey;
  activeTab: DocumentTabKey;
  order: DocumentOrderDto;
  snapshot: DocumentApprovedSnapshot;
  // Work order partial selection
  selectedLineIds: string[];
  onToggleLineId: (lineId: string) => void;
  onSelectAllLines: () => void;
  // QR Label settings
  labelSize: LabelSizeKey;
  onChangeLabelSize: (size: LabelSizeKey) => void;
  labelPrintMode: LabelPrintMode;
  onChangeLabelPrintMode: (mode: LabelPrintMode) => void;
  copiesPerLabel: number;
  onChangeCopiesPerLabel: (copies: number) => void;
  selectedDoorIds: string[];
  onChangeSelectedDoorIds: (ids: string[]) => void;
  labelPlan: LabelPrintPlan;
  // Delivery permit modal trigger
  onOpenDeliveryModal: () => void;
  // Print logs
  printLogs: DocumentPrintLogDto[];
}

export function DocumentsSettingsSidebar({
  darkMode,
  activeRole,
  activeTab,
  order,
  snapshot,
  selectedLineIds,
  onToggleLineId,
  onSelectAllLines,
  labelSize,
  onChangeLabelSize,
  labelPrintMode,
  onChangeLabelPrintMode,
  copiesPerLabel,
  onChangeCopiesPerLabel,
  selectedDoorIds,
  onChangeSelectedDoorIds,
  labelPlan,
  onOpenDeliveryModal,
  printLogs,
}: DocumentsSettingsSidebarProps) {
  const [doorSearch, setDoorSearch] = useState("");
  const rolePerm = DOCUMENT_ROLE_META[activeRole];
  const cardCls = darkMode
    ? "rounded-xl border border-stone-700 bg-[#221E1B] text-stone-100"
    : "rounded-xl border border-[#E6DDD1] bg-white text-[#171412]";
  const subtleCls = darkMode ? "text-stone-400" : "text-[#5C534B]";

  const filteredDoors = useMemo(() => {
    const q = doorSearch.trim().toLowerCase();
    if (!q) return snapshot.doors;
    return snapshot.doors.filter(
      (d) =>
        d.doorId.toLowerCase().includes(q) ||
        d.lineId.toLowerCase().includes(q) ||
        d.modelCode.toLowerCase().includes(q) ||
        d.colorNameAr.toLowerCase().includes(q)
    );
  }, [snapshot.doors, doorSearch]);

  const selectedDoorSet = useMemo(() => new Set(selectedDoorIds), [selectedDoorIds]);

  const toggleDoor = (doorId: string) => {
    if (selectedDoorSet.has(doorId)) {
      onChangeSelectedDoorIds(selectedDoorIds.filter((id) => id !== doorId));
    } else {
      onChangeSelectedDoorIds([...selectedDoorIds, doorId]);
    }
  };

  const selectByLine = (lineId: string) => {
    const ids = snapshot.doors.filter((d) => d.lineId === lineId).map((d) => d.doorId);
    onChangeSelectedDoorIds(ids);
  };

  const delivery = order.deliveryPermit;
  const orderLogs = printLogs.filter((l) => l.orderCode === order.orderCode).slice(0, 6);

  return (
    <div className="space-y-4">
      {/* 1. Active Document Print Settings Card */}
      <section className={`${cardCls} p-4 shadow-sm`}>
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-stone-200/70 pb-2.5 dark:border-stone-700">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#B87A3D]" />
            <h3 className="text-sm font-black">
              إعدادات {DOCUMENT_TAB_META[activeTab].labelAr}
            </h3>
          </div>
          <span className="rounded bg-[#0E6B4E]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0E6B4E]">
            {DOCUMENT_TAB_META[activeTab].paperBadgeAr}
          </span>
        </div>

        {/* WORK ORDER SETTINGS */}
        {activeTab === "work_order" ? (
          <div className="space-y-3 text-xs">
            <p className={subtleCls}>
              يطبع أمر التشغيل بمقاس A4 متضمناً البنود المحددة وجميع معرفات الأبواب التابعة
              والرسومات الهندسية ومسار المحطات الخمس.
            </p>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold">نطاق البنود للطباعة:</span>
                <button
                  type="button"
                  onClick={onSelectAllLines}
                  className="text-[11px] font-bold text-[#0E6B4E] hover:underline"
                >
                  تحديد كامل الطلب ({snapshot.lines.length})
                </button>
              </div>
              <div className="space-y-1.5">
                {snapshot.lines.map((line) => {
                  const checked =
                    selectedLineIds.length === 0 || selectedLineIds.includes(line.lineId);
                  return (
                    <label
                      key={line.lineId}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 transition ${
                        checked
                          ? darkMode
                            ? "border-[#0E6B4E] bg-[#0E6B4E]/15"
                            : "border-[#0E6B4E] bg-emerald-50/70"
                          : darkMode
                            ? "border-stone-700 bg-stone-900/40"
                            : "border-stone-200 bg-stone-50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => onToggleLineId(line.lineId)}
                          className="h-4 w-4 accent-[#0E6B4E]"
                        />
                        <div>
                          <span className="font-mono font-bold">{line.lineId}</span>
                          <span className="mx-1.5 text-stone-400">•</span>
                          <span className="font-semibold">{line.configuration.model}</span>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-bold">
                        {line.quantity} أبواب
                      </span>
                    </label>
                  );
                })}
              </div>
              {selectedLineIds.length > 0 &&
              selectedLineIds.length < snapshot.lines.length ? (
                <p className="rounded border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-950">
                  سيتم وسم المستند بوضوح بعبارة «مستند جزئي» لعدم شموله كامل الطلب.
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* QR LABELS SETTINGS */}
        {activeTab === "qr_labels" ? (
          <div className="space-y-4 text-xs">
            {/* Physical Label Size Selector */}
            <div>
              <label className="mb-1.5 block font-bold">مقاس الملصق الفعلي (مم)</label>
              <div className="grid grid-cols-1 gap-1.5">
                {(["50x30", "70x40", "100x50"] as LabelSizeKey[]).map((key) => {
                  const p = LABEL_SIZE_PRESETS[key];
                  const active = labelSize === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      data-testid={`label-size-btn-${key}`}
                      onClick={() => onChangeLabelSize(key)}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-right transition ${
                        active
                          ? "border-[#0E6B4E] bg-[#0E6B4E] font-bold text-white"
                          : darkMode
                            ? "border-stone-700 bg-stone-900/50 text-stone-200 hover:border-stone-500"
                            : "border-stone-200 bg-[#FAF8F5] text-stone-800 hover:border-[#B87A3D]"
                      }`}
                    >
                      <span>{p.labelAr}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          active ? "text-emerald-100" : subtleCls
                        }`}
                      >
                        {p.perA4Page}/A4
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Print Mode Selector */}
            <div>
              <label className="mb-1.5 block font-bold">نمط الطباعة</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="print-mode-a4"
                  onClick={() => onChangeLabelPrintMode("a4_sheet")}
                  className={`rounded-lg border px-2.5 py-2 text-center font-bold transition ${
                    labelPrintMode === "a4_sheet"
                      ? "border-[#171412] bg-[#171412] text-white"
                      : darkMode
                        ? "border-stone-700 bg-stone-900/50 text-stone-200"
                        : "border-stone-200 bg-stone-50 text-stone-700"
                  }`}
                >
                  ورق ملصقات A4
                </button>
                <button
                  type="button"
                  data-testid="print-mode-thermal"
                  onClick={() => onChangeLabelPrintMode("thermal_roll")}
                  className={`rounded-lg border px-2.5 py-2 text-center font-bold transition ${
                    labelPrintMode === "thermal_roll"
                      ? "border-[#B87A3D] bg-[#B87A3D] text-white"
                      : darkMode
                        ? "border-stone-700 bg-stone-900/50 text-stone-200"
                        : "border-stone-200 bg-stone-50 text-stone-700"
                  }`}
                >
                  طابعة حرارية
                </button>
              </div>
              <p className={`mt-1.5 text-[10.5px] leading-relaxed ${subtleCls}`}>
                ملاحظة طباعية: إعدادات الطابعة وتعريفها وهوامش المتصفح قد تؤثر في المقاس
                النهائي؛ تأكد من ضبط التحجيم على <strong>100%</strong> عند استخدام الطابعة
                الحرارية.
              </p>
            </div>

            {/* Copies per label */}
            <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-200/80 px-3 py-2 dark:border-stone-700">
              <span className="font-bold">عدد النسخ لكل ملصق:</span>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => onChangeCopiesPerLabel(n)}
                    className={`h-7 w-7 rounded font-mono text-xs font-bold transition ${
                      copiesPerLabel === n
                        ? "bg-[#0E6B4E] text-white"
                        : darkMode
                          ? "bg-stone-800 text-stone-200"
                          : "bg-stone-100 text-stone-800"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            {/* Door Selection List */}
            <div className="space-y-2 border-t border-stone-200/70 pt-3 dark:border-stone-700">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <Tag className="h-3.5 w-3.5 text-[#0E6B4E]" />
                  الأبواب المحددة ({labelPlan.totalSelectedDoors}/{snapshot.doors.length})
                </span>
                <span
                  data-testid="selected-labels-summary"
                  className="rounded bg-emerald-100 px-2 py-0.5 font-mono text-[10.5px] font-black text-emerald-950"
                >
                  {labelPlan.totalLabels} ملصق
                </span>
              </div>

              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  data-testid="select-all-doors-btn"
                  onClick={() =>
                    onChangeSelectedDoorIds(snapshot.doors.map((d) => d.doorId))
                  }
                  className="rounded border border-stone-300 px-2 py-1 text-[10.5px] font-bold hover:border-[#0E6B4E] dark:border-stone-600"
                >
                  تحديد الكل
                </button>
                <button
                  type="button"
                  data-testid="clear-all-doors-btn"
                  onClick={() => onChangeSelectedDoorIds([])}
                  className="rounded border border-stone-300 px-2 py-1 text-[10.5px] font-bold hover:border-rose-500 dark:border-stone-600"
                >
                  إلغاء الكل
                </button>
                {snapshot.lines.map((l) => (
                  <button
                    key={l.lineId}
                    type="button"
                    onClick={() => selectByLine(l.lineId)}
                    className="rounded border border-stone-300 px-2 py-1 font-mono text-[10.5px] font-bold hover:border-[#B87A3D] dark:border-stone-600"
                  >
                    {l.lineId} ({l.doorIds.length})
                  </button>
                ))}
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute right-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
                <input
                  type="text"
                  value={doorSearch}
                  onChange={(e) => setDoorSearch(e.target.value)}
                  placeholder="ابحث برقم الباب DR-000481..."
                  className={`w-full rounded-lg border py-1.5 pr-8 pl-2.5 text-xs outline-none focus:border-[#0E6B4E] ${
                    darkMode
                      ? "border-stone-700 bg-stone-900 text-stone-100"
                      : "border-stone-300 bg-[#FAF8F5] text-stone-900"
                  }`}
                />
              </div>

              <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                {filteredDoors.map((door) => {
                  const checked = selectedDoorSet.has(door.doorId);
                  return (
                    <label
                      key={door.doorId}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                        checked
                          ? darkMode
                            ? "border-[#0E6B4E] bg-[#0E6B4E]/15"
                            : "border-[#0E6B4E] bg-emerald-50/70"
                          : darkMode
                            ? "border-stone-700/70 bg-stone-900/40"
                            : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          data-testid={`door-checkbox-${door.doorId}`}
                          checked={checked}
                          onChange={() => toggleDoor(door.doorId)}
                          className="h-3.5 w-3.5 accent-[#0E6B4E]"
                        />
                        <span className="font-mono font-black" dir="ltr">
                          {door.doorId}
                        </span>
                      </div>
                      <span className={`font-mono text-[10px] ${subtleCls}`}>
                        {door.lineId} • {door.modelCode}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* MATERIAL ISSUE SETTINGS */}
        {activeTab === "material_issue" ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-stone-200 p-2.5 dark:border-stone-700">
              <p className={`text-[10.5px] ${subtleCls}`}>حالة أمر الصرف</p>
              <p className="mt-0.5 font-black">{snapshot.materialIssue.statusLabelAr}</p>
            </div>
            {snapshot.materialIssue.hasShortage ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-rose-950">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
                <p className="text-[11px] font-semibold">
                  يوجد عجز مخزني مسجل في جدول المواد ويظهر بوضوح في النسخة المطبوعة.
                </p>
              </div>
            ) : null}
            <p className={`text-[11px] leading-relaxed ${subtleCls}`}>
              القاعدة المخزنية: طباعة أمر الصرف <strong>لا تخصم الرصيد المخزني</strong> ولا
              تسجل حركة صرف فعلية قبل توقيع أمين المستودع والمستلم.
            </p>
          </div>
        ) : null}

        {/* ACCOUNT STATEMENT SETTINGS */}
        {activeTab === "account_statement" ? (
          <div className="space-y-2.5 text-xs">
            {order.accountStatement.redactedForRole ? (
              <p className="text-amber-700 dark:text-amber-300">
                كشف الحساب محجوب للدور الحالي.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className={subtleCls}>إجمالي الطلب (شامل 15%):</span>
                  <strong className="font-mono" dir="ltr">
                    {formatSarFromHalala(order.accountStatement.grandTotalHalala)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className={subtleCls}>الدفعات المؤكدة فقط:</span>
                  <strong className="font-mono text-[#0E6B4E]" dir="ltr">
                    {formatSarFromHalala(order.accountStatement.confirmedPaidHalala)}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span className={subtleCls}>دفعات معلقة (غير مخصومة):</span>
                  <strong className="font-mono text-amber-700 dark:text-amber-400" dir="ltr">
                    {formatSarFromHalala(order.accountStatement.pendingPaidHalala)}
                  </strong>
                </div>
                <div className="flex items-center justify-between border-t border-stone-200 pt-2 dark:border-stone-700">
                  <span className="font-bold">الرصيد غير المسدد:</span>
                  <strong className="font-mono text-sm font-black" dir="ltr">
                    {formatSarFromHalala(order.accountStatement.unpaidBalanceHalala)}
                  </strong>
                </div>
                <p className={`pt-1 text-[10.5px] leading-relaxed ${subtleCls}`}>
                  كشف حساب تجاري غير ضريبي — لا يحمل رمز QR ضريبي ZATCA.
                </p>
              </>
            )}
          </div>
        ) : null}
      </section>

      {/* 2. Independent Delivery Permit Gate Card (Section 13 — NOT a 5th Tab!) */}
      {rolePerm.canViewDeliveryPermit ? (
        <section
          data-testid="delivery-permit-card"
          className={`rounded-xl border-2 p-4 shadow-sm ${
            delivery.eligible
              ? darkMode
                ? "border-emerald-500 bg-emerald-950/30 text-emerald-50"
                : "border-emerald-600 bg-emerald-50/70 text-emerald-950"
              : darkMode
                ? "border-stone-600 bg-[#221E1B] text-stone-100"
                : "border-stone-300 bg-[#FAF8F5] text-[#171412]"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              {delivery.eligible ? (
                <ShieldCheck className="h-5 w-5 text-emerald-600" />
              ) : (
                <Lock className="h-5 w-5 text-amber-700 dark:text-amber-400" />
              )}
              <div>
                <h3 className="text-sm font-black">إذن التسليم</h3>
                <p className={`text-[10.5px] ${subtleCls}`}>
                  وظيفة مستقلة محكومة بشروط الجاهزية والسداد
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                delivery.eligible
                  ? "bg-emerald-600 text-white"
                  : "bg-amber-200 text-amber-950"
              }`}
            >
              {delivery.eligible ? "مؤهل" : "غير متاح"}
            </span>
          </div>

          <p
            data-testid="delivery-permit-banner"
            className="mt-2.5 rounded-lg border border-current/15 bg-white/80 px-3 py-2 text-xs font-extrabold text-[#171412] dark:bg-stone-900/70 dark:text-stone-100"
          >
            {delivery.requiredBannerAr}
          </p>

          <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded border border-stone-200/80 bg-white/70 px-2 py-1.5 dark:border-stone-700 dark:bg-stone-900/40">
              <span className={`block text-[10px] ${subtleCls}`}>الأبواب الجاهزة</span>
              <strong className="font-mono">
                {delivery.readyDoorCount} / {delivery.totalDoorCount}
              </strong>
              {delivery.notReadyCount > 0 ? (
                <span className="mr-1 text-[10px] font-bold text-rose-700 dark:text-rose-400">
                  ({delivery.notReadyCount} غير جاهزة)
                </span>
              ) : null}
            </div>
            <div className="rounded border border-stone-200/80 bg-white/70 px-2 py-1.5 dark:border-stone-700 dark:bg-stone-900/40">
              <span className={`block text-[10px] ${subtleCls}`}>الرصيد المتبقي</span>
              <strong className="font-mono" dir="ltr">
                {order.accountStatement.redactedForRole
                  ? delivery.unpaidBalanceHalala === 0
                    ? "مسدد بالكامل"
                    : "غير مسدد"
                  : formatSarFromHalala(delivery.unpaidBalanceHalala)}
              </strong>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            <button
              type="button"
              data-testid="delivery-permit-action-btn"
              disabled={!delivery.eligible}
              onClick={onOpenDeliveryModal}
              className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition ${
                delivery.eligible
                  ? "bg-[#0E6B4E] text-white hover:bg-emerald-800"
                  : "cursor-not-allowed border border-stone-300 bg-stone-200/90 text-stone-500 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-400"
              }`}
            >
              {delivery.eligible ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  تأكيد أهلية إذن التسليم (جميع الشروط متحققة)
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5" />
                  إصدار إذن التسليم (مقفل)
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="delivery-permit-reasons-btn"
              onClick={onOpenDeliveryModal}
              className={`w-full rounded-lg border px-3 py-1.5 text-[11px] font-bold transition ${
                darkMode
                  ? "border-stone-600 bg-stone-800 text-stone-200 hover:border-stone-400"
                  : "border-stone-300 bg-white text-stone-800 hover:border-[#171412]"
              }`}
            >
              {delivery.eligible
                ? "استعراض شروط الجاهزية الأربعة المستوفاة"
                : "عرض أسباب عدم الإتاحة"}
            </button>
          </div>
        </section>
      ) : null}

      {/* 3. Honest Print Activity Log (PostgreSQL — Section 20) */}
      <section className={`${cardCls} p-4 shadow-sm`}>
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#0E6B4E]" />
            <h3 className="text-xs font-black">سجل فتح نافذة الطباعة</h3>
          </div>
          <span className={`font-mono text-[10px] ${subtleCls}`}>
            {orderLogs.length} أحداث
          </span>
        </div>

        <p className={`mb-2.5 text-[10.5px] leading-relaxed ${subtleCls}`}>
          يوثّق السجل <strong>فتح معاينة/نافذة الطباعة فقط</strong> ولا يدّعي إتمام خروج
          الورق فعلياً من الطابعة.
        </p>

        {orderLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-300 p-3 text-center text-[11px] text-stone-500 dark:border-stone-700">
            <Printer className="mx-auto mb-1 h-4 w-4 opacity-50" />
            لم تُفتح نافذة الطباعة لهذا الطلب بعد.
          </div>
        ) : (
          <ul className="space-y-2">
            {orderLogs.map((log) => (
              <li
                key={log.id}
                className={`rounded-lg border p-2 text-[11px] ${
                  darkMode
                    ? "border-stone-700 bg-stone-900/50"
                    : "border-stone-200 bg-[#FAF8F5]"
                }`}
              >
                <div className="flex items-center justify-between gap-1 font-bold">
                  <span className="flex items-center gap-1">
                    <QrCode className="h-3 w-3 text-[#B87A3D]" />
                    {DOCUMENT_TAB_META[log.documentType]?.shortLabelAr ?? log.documentType}
                  </span>
                  <span className="font-mono text-[10px] text-[#0E6B4E]">
                    {log.specVersion}
                  </span>
                </div>
                <p className={`mt-0.5 text-[10px] ${subtleCls}`}>
                  {log.actorName}
                  {log.selectedDoorCount ? ` • ${log.selectedDoorCount} ملصق` : ""}
                  {log.labelSizeMm ? ` • ${log.labelSizeMm}` : ""}
                </p>
                <p className="mt-0.5 flex items-center gap-1 text-[9.5px] text-stone-500">
                  <Clock className="h-3 w-3" />
                  فتح نافذة الطباعة •{" "}
                  {new Date(log.occurredAt).toLocaleTimeString("ar-SA", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
