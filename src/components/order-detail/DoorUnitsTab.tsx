"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Eye,
  Filter,
  Layers,
  PauseCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import { MiniDoorThumbnail } from "@/components/configurator/MiniDoorThumbnail";
import { DOOR_UNIT_STATUS_META } from "@/domain/orders/constants";
import type { DoorUnitState } from "@/domain/orders/types";
import {
  DOOR_5_STATIONS,
  DOOR_QUALITY_META,
  STATION_STATE_META,
} from "@/domain/order-detail/constants";
import type {
  Door5StationCode,
  Order360DerivedMetrics,
  Order360DoorUnit,
  Order360LineItem,
} from "@/domain/order-detail/types";

interface Props {
  orderCode?: string;
  orderStatus?: string;
  doors: Order360DoorUnit[];
  lines: Order360LineItem[];
  metrics: Order360DerivedMetrics;
  darkMode: boolean;
  onSelectDoor: (door: Order360DoorUnit) => void;
}

export function DoorUnitsTab({
  orderCode,
  orderStatus,
  doors,
  lines,
  metrics,
  darkMode,
  onSelectDoor,
}: Props) {
  const [searchCode, setSearchCode] = useState("");
  const [statusFilter, setStatusFilter] = useState<DoorUnitState | "ALL">("ALL");
  const [lineFilter, setLineFilter] = useState<string>("ALL");
  const [stationFilter, setStationFilter] = useState<Door5StationCode | "ALL">("ALL");
  const [groupByLine, setGroupByLine] = useState(false);

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const filteredDoors = useMemo(() => {
    const q = searchCode.trim().toLowerCase();
    return doors.filter((d) => {
      if (q && !d.doorCode.toLowerCase().includes(q) && !d.lineId.toLowerCase().includes(q)) {
        return false;
      }
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (lineFilter !== "ALL" && d.lineId !== lineFilter) return false;
      if (stationFilter !== "ALL") {
        const stState = d.stationStates[stationFilter];
        if (stState !== "IN_PROGRESS" && stState !== "ON_HOLD" && stState !== "REWORK" && stState !== "WAITING") {
          return false;
        }
      }
      return true;
    });
  }, [doors, searchCode, statusFilter, lineFilter, stationFilter]);

  const groupedByLine = useMemo(() => {
    const map = new Map<string, Order360DoorUnit[]>();
    for (const d of filteredDoors) {
      const arr = map.get(d.lineId) ?? [];
      arr.push(d);
      map.set(d.lineId, arr);
    }
    return Array.from(map.entries());
  }, [filteredDoors]);

  const renderDoorCard = (door: Order360DoorUnit) => (
    <div
      key={door.doorCode}
      data-testid={`door-card-${door.doorCode}`}
      className={`flex flex-col justify-between rounded-2xl border p-4 shadow-sm transition hover:border-[#B87A3D] ${cardCls}`}
    >
      <div className="space-y-3">
        {/* Top Row: Thumbnail + Code + Status */}
        <div className="flex items-start gap-3">
          <div className="shrink-0">
            <MiniDoorThumbnail
              config={{
                leafType: "single",
                openingWidthMm: door.widthMm,
                openingHeightMm: door.heightMm,
                wallThicknessMm: door.wallThicknessMm,
                model: door.modelCode,
                color: door.colorCode,
                hingeSide: "right",
                swingDirection: "push",
                frameOption: "with_frame",
                architraveOption: "both_sides",
                lockType: "standard",
              }}
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span dir="ltr" className="font-mono text-sm font-black">
                {door.doorCode}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-extrabold ${DOOR_UNIT_STATUS_META[door.status].badgeClass}`}
              >
                {DOOR_UNIT_STATUS_META[door.status].labelAr}
              </span>
            </div>
            <div className="text-[11px] font-bold text-stone-600 dark:text-stone-300">
              {door.lineId} · موديل {door.modelCode} · {door.colorNameAr}
            </div>
            <div className="text-[11px] text-stone-500">
              <span dir="ltr" className="font-mono font-semibold">
                {door.widthMm} × {door.heightMm} مم
              </span>{" "}
              (جدار {door.wallThicknessMm} مم)
            </div>
          </div>
        </div>

        {/* 5-Station Mini Indicator (STRICTLY 5 stations — QC displayed independently!) */}
        <div className={`rounded-xl border p-2.5 ${softBox}`}>
          <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold text-stone-500">
            <span>المحطات الـ 5</span>
            <span>
              {
                DOOR_5_STATIONS.filter(
                  (s) => door.stationStates[s.code] === "COMPLETED"
                ).length
              }
              /5 مكتملة
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {DOOR_5_STATIONS.map((st) => {
              const stState = door.stationStates[st.code];
              const meta = STATION_STATE_META[stState];
              return (
                <div
                  key={st.code}
                  title={`${st.labelAr}: ${meta.labelAr}`}
                  className="flex flex-col items-center gap-1"
                >
                  <div
                    className={`h-2 w-full rounded-full border ${meta.dotClass}`}
                  />
                  <span className="truncate text-[9px] font-semibold text-stone-500">
                    {st.labelAr.split(" ")[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Independent Quality Badge */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10.5px]">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${DOOR_QUALITY_META[door.qualityState].badgeClass}`}
          >
            <ShieldCheck className="h-3 w-3" />
            <span>{DOOR_QUALITY_META[door.qualityState].labelAr}</span>
          </span>
          <span className="text-stone-500">
            {door.operations.length} عملية مسجلة
          </span>
        </div>

        {/* Hold or Rework Snippet */}
        {door.status === "ON_HOLD" && door.holdReasonAr && (
          <div className="flex items-start gap-1.5 rounded-xl border border-amber-300 bg-amber-50 p-2 text-[10.5px] font-semibold text-amber-950">
            <PauseCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
            <span className="line-clamp-2">{door.holdReasonAr}</span>
          </div>
        )}
        {door.status === "REWORK" && door.reworkReasonAr && (
          <div className="flex items-start gap-1.5 rounded-xl border border-rose-300 bg-rose-50 p-2 text-[10.5px] font-semibold text-rose-950">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700" />
            <span className="line-clamp-2">{door.reworkReasonAr}</span>
          </div>
        )}
      </div>

      {/* Journey CTA */}
      <button
        type="button"
        data-testid={`open-door-journey-${door.doorCode}`}
        onClick={() => onSelectDoor(door)}
        className={`mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-extrabold transition ${
          darkMode
            ? "border-stone-700 bg-stone-900 hover:border-[#0E6B4E] hover:text-emerald-300"
            : "border-[#D8CEC0] bg-[#FAF8F5] hover:border-[#0E6B4E] hover:text-[#0E6B4E]"
        }`}
      >
        <Eye className="h-3.5 w-3.5" />
        <span>عرض رحلة الباب والمدد الفعلية</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-4" data-testid="tab-panel-doors">
      {/* Distribution Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "إجمالي الأبواب", val: metrics.totalDoors, filter: "ALL" as const, cls: "text-[#171412] dark:text-stone-100" },
          { label: "جاهز (بعد الجودة)", val: metrics.readyDoors, filter: "READY" as const, cls: "text-[#0E6B4E]" },
          { label: "في محطة الإنتاج", val: metrics.inStationDoors, filter: "IN_STATION" as const, cls: "text-sky-700 dark:text-sky-400" },
          { label: "بانتظار الإنتاج", val: metrics.waitingDoors, filter: "WAITING_PRODUCTION" as const, cls: "text-stone-600 dark:text-stone-300" },
          { label: "متوقف (Hold)", val: metrics.heldDoors, filter: "ON_HOLD" as const, cls: "text-amber-700 dark:text-amber-400" },
          { label: "إعادة عمل (Rework)", val: metrics.reworkDoors, filter: "REWORK" as const, cls: "text-rose-700 dark:text-rose-400" },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => setStatusFilter(item.filter)}
            className={`rounded-2xl border p-3 text-right transition ${
              statusFilter === item.filter
                ? "border-[#0E6B4E] ring-1 ring-[#0E6B4E]"
                : cardCls
            }`}
          >
            <div className="text-[11px] font-semibold text-stone-500">{item.label}</div>
            <div className={`mt-1 font-mono text-xl font-black ${item.cls}`}>
              {item.val}
            </div>
          </button>
        ))}
      </div>

      {/* Filters Toolbar */}
      <div className={`flex flex-wrap items-center gap-2.5 rounded-2xl border p-3 ${cardCls}`}>
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={searchCode}
            onChange={(e) => setSearchCode(e.target.value)}
            data-testid="doors-search-input"
            placeholder="بحث برقم الباب (مثل DR-000488)..."
            className={`w-full rounded-xl border py-2 pl-3 pr-9 text-xs outline-none focus:border-[#0E6B4E] ${inputCls}`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-stone-400" />
          <select
            value={lineFilter}
            onChange={(e) => setLineFilter(e.target.value)}
            aria-label="تصفية حسب البند"
            className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
          >
            <option value="ALL">كل البنود ({lines.length})</option>
            {lines.map((l) => (
              <option key={l.lineId} value={l.lineId}>
                {l.lineId} — {l.configuration.model} ({l.quantity})
              </option>
            ))}
          </select>

          <select
            value={stationFilter}
            onChange={(e) => setStationFilter(e.target.value as Door5StationCode | "ALL")}
            aria-label="تصفية حسب المحطة النشطة"
            className={`rounded-xl border px-2.5 py-2 text-xs font-bold ${inputCls}`}
          >
            <option value="ALL">كل المحطات</option>
            {DOOR_5_STATIONS.map((s) => (
              <option key={s.code} value={s.code}>
                محطة {s.labelAr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setGroupByLine((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
              groupByLine
                ? "border-[#0E6B4E] bg-[#0E6B4E] text-white"
                : inputCls
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>تجميع حسب البند</span>
          </button>
        </div>
      </div>

      {/* Door Cards Grid */}
      {doors.length === 0 ? (
        <div
          data-testid="doors-pre-approval-empty-state"
          className={`space-y-4 rounded-2xl border p-6 ${cardCls}`}
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-black">
                <ShieldCheck className="h-5 w-5 text-[#B87A3D]" />
                <span>بانتظار اعتماد الطلب لتوليد معرفات الأبواب الفردية (DR-XXXXXX) وملصقات QR</span>
              </div>
              <p className="text-xs leading-relaxed text-stone-500">
                يحتوي هذا الطلب على <strong>{lines.length} بنود</strong> بإجمالي{" "}
                <strong>{lines.reduce((s, l) => s + l.quantity, 0)} باباً</strong>. بمجرد استكمال
                المراجعة الفنية واعتماد مدير المصنع في الشاشة 07 ستظهر جميع وحدات الأبواب الفردية
                ورموز QR هنا تلقائياً.
              </p>
            </div>
            {orderCode &&
              (orderStatus === "SUBMITTED" ||
                orderStatus === "IN_REVIEW" ||
                orderStatus === "AWAITING_APPROVAL") && (
                <Link
                  href={`/approval?role=${orderStatus === "AWAITING_APPROVAL" ? "factory_manager" : "coordinator"}&orderId=${encodeURIComponent(orderCode)}`}
                  data-testid="doors-empty-open-approval-link"
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#B87A3D] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-[#99612B]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>فتح الطلب في المراجعة والاعتماد (07)</span>
                </Link>
              )}
          </div>

          {lines.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {lines.map((line) => (
                <div
                  key={line.lineId}
                  className={`flex items-start gap-3 rounded-2xl border p-3.5 ${softBox}`}
                >
                  <MiniDoorThumbnail config={line.configuration} />
                  <div className="min-w-0 flex-1 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span dir="ltr" className="font-mono font-black">
                        {line.lineId}
                      </span>
                      <span className="rounded-full bg-[#0E6B4E]/15 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-[#0E6B4E]">
                        الكمية: {line.quantity}
                      </span>
                    </div>
                    <div className="font-bold">
                      موديل {line.configuration.model} ·{" "}
                      <span dir="ltr" className="font-mono">
                        {line.configuration.openingWidthMm}×{line.configuration.openingHeightMm} مم
                      </span>
                    </div>
                    {line.locationNote && (
                      <div className="truncate text-[11px] text-stone-500">
                        {line.locationNote}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : filteredDoors.length === 0 ? (
        <div className={`rounded-2xl border p-8 text-center text-xs text-stone-500 ${cardCls}`}>
          لا توجد أبواب مطابقة لخيارات التصفية الحالية.
        </div>
      ) : groupByLine ? (
        <div className="space-y-5">
          {groupedByLine.map(([lineId, groupDoors]) => {
            const lineInfo = lines.find((l) => l.lineId === lineId);
            return (
              <div key={lineId} className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black">
                  <span>
                    {lineId} — {lineInfo?.locationNote ?? "بند أبواب"} ({groupDoors.length} باب)
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {groupDoors.map(renderDoorCard)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredDoors.map(renderDoorCard)}
        </div>
      )}
    </div>
  );
}
