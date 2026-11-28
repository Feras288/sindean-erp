"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckSquare,
  Edit3,
  Layers,
  Lock,
  Save,
  Sliders,
  Square,
} from "lucide-react";
import {
  CPQ_ARCHITRAVE_OPTIONS,
  CPQ_COLOR_LIST,
  CPQ_COLORS,
  CPQ_FRAME_OPTIONS,
  CPQ_LOCK_LIST,
  CPQ_LOCK_OPTIONS,
  CPQ_MODEL_LIST,
  CPQ_MODELS,
} from "@/domain/cpq/config";
import type { DoorConfiguration } from "@/domain/cpq/types";
import {
  REVISION_DOOR_STATUS_META,
  REVISION_STATIONS_ORDERED,
} from "@/domain/revisions/config";
import type {
  RevisionDoorUnit,
  SpecFieldDiff,
} from "@/domain/revisions/types";

interface Props {
  doors: RevisionDoorUnit[];
  affectedDoorIds: string[];
  focusedDoorId: string;
  beforeConfig: DoorConfiguration;
  afterConfig: DoorConfiguration;
  diffs: SpecFieldDiff[];
  editable: boolean;
  reasonAr: string;
  applyToAllSelected: boolean;
  darkMode: boolean;
  busy: boolean;
  onToggleDoorSelection: (doorId: string) => void;
  onSelectLineDoors: (lineId: string) => void;
  onClearDoorSelection: () => void;
  onFocusDoor: (doorId: string) => void;
  onToggleApplyToAll: (v: boolean) => void;
  onReasonChange: (v: string) => void;
  onPatchConfig: (patch: Partial<DoorConfiguration>) => void;
  onResetProposedToApproved: () => void;
  onSaveDraft: () => Promise<void>;
  onHighlightZone: (zone: SpecFieldDiff["svgZone"] | null) => void;
}

export function RevisionDoorSelectorAndEditor({
  doors,
  affectedDoorIds,
  focusedDoorId,
  beforeConfig,
  afterConfig,
  diffs,
  editable,
  reasonAr,
  applyToAllSelected,
  darkMode,
  busy,
  onToggleDoorSelection,
  onSelectLineDoors,
  onClearDoorSelection,
  onFocusDoor,
  onToggleApplyToAll,
  onReasonChange,
  onPatchConfig,
  onResetProposedToApproved,
  onSaveDraft,
  onHighlightZone,
}: Props) {
  const [showAllSpecsInTable, setShowAllSpecsInTable] = useState(false);

  const uniqueLines = useMemo(
    () => Array.from(new Set(doors.map((d) => d.lineId))),
    [doors]
  );

  const cardCls = darkMode
    ? "border-stone-800 bg-[#1B1815] text-stone-100"
    : "border-[#E3D9CB] bg-white text-[#171412]";
  const softBox = darkMode
    ? "border-stone-800 bg-stone-900/70"
    : "border-[#EAE2D6] bg-[#FAF8F5]";
  const inputCls = darkMode
    ? "border-stone-700 bg-stone-900 text-stone-100"
    : "border-[#D8CEC0] bg-white text-[#171412]";

  const stationLabel = (code: string) => {
    const found = REVISION_STATIONS_ORDERED.find((s) => s.code === code);
    if (found) return found.labelAr;
    if (code === "FINISHED") return "مكتمل الجودة";
    return code;
  };

  const allSpecRows = useMemo(() => {
    const diffMap = new Map(diffs.map((d) => [d.fieldKey, d]));
    const rows: Array<{
      key: keyof DoorConfiguration;
      labelAr: string;
      beforeAr: string;
      afterAr: string;
      changed: boolean;
      impactAr: string;
      svgZone: SpecFieldDiff["svgZone"];
    }> = [
      {
        key: "openingWidthMm",
        labelAr: "عرض الفتحة",
        beforeAr: `${beforeConfig.openingWidthMm} مم`,
        afterAr: `${afterConfig.openingWidthMm} مم`,
        changed: diffMap.has("openingWidthMm"),
        impactAr: diffMap.get("openingWidthMm")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "width",
      },
      {
        key: "openingHeightMm",
        labelAr: "ارتفاع الفتحة",
        beforeAr: `${beforeConfig.openingHeightMm} مم`,
        afterAr: `${afterConfig.openingHeightMm} مم`,
        changed: diffMap.has("openingHeightMm"),
        impactAr: diffMap.get("openingHeightMm")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "height",
      },
      {
        key: "wallThicknessMm",
        labelAr: "سماكة الجدار",
        beforeAr: `${beforeConfig.wallThicknessMm} مم`,
        afterAr: `${afterConfig.wallThicknessMm} مم`,
        changed: diffMap.has("wallThicknessMm"),
        impactAr: diffMap.get("wallThicknessMm")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "wall",
      },
      {
        key: "model",
        labelAr: "الموديل",
        beforeAr: `${CPQ_MODELS[beforeConfig.model].nameAr} (${beforeConfig.model})`,
        afterAr: `${CPQ_MODELS[afterConfig.model].nameAr} (${afterConfig.model})`,
        changed: diffMap.has("model"),
        impactAr: diffMap.get("model")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "leaf",
      },
      {
        key: "color",
        labelAr: "اللون والتشطيب",
        beforeAr: CPQ_COLORS[beforeConfig.color].nameAr,
        afterAr: CPQ_COLORS[afterConfig.color].nameAr,
        changed: diffMap.has("color"),
        impactAr: diffMap.get("color")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "finish",
      },
      {
        key: "hingeSide",
        labelAr: "جهة المفصلات",
        beforeAr: beforeConfig.hingeSide === "right" ? "يمين" : "يسار",
        afterAr: afterConfig.hingeSide === "right" ? "يمين" : "يسار",
        changed: diffMap.has("hingeSide"),
        impactAr: diffMap.get("hingeSide")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "swing",
      },
      {
        key: "swingDirection",
        labelAr: "اتجاه الفتح",
        beforeAr: beforeConfig.swingDirection === "push" ? "دفع" : "سحب",
        afterAr: afterConfig.swingDirection === "push" ? "دفع" : "سحب",
        changed: diffMap.has("swingDirection"),
        impactAr: diffMap.get("swingDirection")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "swing",
      },
      {
        key: "frameOption",
        labelAr: "الحلق",
        beforeAr: CPQ_FRAME_OPTIONS[beforeConfig.frameOption].nameAr,
        afterAr: CPQ_FRAME_OPTIONS[afterConfig.frameOption].nameAr,
        changed: diffMap.has("frameOption"),
        impactAr: diffMap.get("frameOption")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "frame",
      },
      {
        key: "architraveOption",
        labelAr: "البراويز",
        beforeAr: CPQ_ARCHITRAVE_OPTIONS[beforeConfig.architraveOption].nameAr,
        afterAr: CPQ_ARCHITRAVE_OPTIONS[afterConfig.architraveOption].nameAr,
        changed: diffMap.has("architraveOption"),
        impactAr: diffMap.get("architraveOption")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "frame",
      },
      {
        key: "lockType",
        labelAr: "القفل",
        beforeAr: CPQ_LOCK_OPTIONS[beforeConfig.lockType].nameAr,
        afterAr: CPQ_LOCK_OPTIONS[afterConfig.lockType].nameAr,
        changed: diffMap.has("lockType"),
        impactAr: diffMap.get("lockType")?.impactNoteAr ?? "بدون تغيير",
        svgZone: "lock",
      },
    ];
    return showAllSpecsInTable ? rows : rows.filter((r) => r.changed);
  }, [beforeConfig, afterConfig, diffs, showAllSpecsInTable]);

  return (
    <div className="space-y-4">
      {/* 1. Affected Doors Selection Section */}
      <section
        data-testid="affected-doors-section"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black">
              اختيار الأبواب المتأثرة ({affectedDoorIds.length} من أصل {doors.length})
            </h3>
            <p className="text-[11px] text-stone-500">
              اختيار باب واحد من بند لا يغيّر بقية أبواب البند — ولا يغيّر حالة الباب التشغيلية أثناء
              التحرير.
            </p>
          </div>

          {editable && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {uniqueLines.map((ln) => (
                <button
                  key={ln}
                  type="button"
                  onClick={() => onSelectLineDoors(ln)}
                  className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-2.5 py-1 font-bold hover:border-[#0E6B4E] dark:border-stone-700"
                >
                  <Layers className="h-3 w-3 text-[#B87A3D]" />
                  <span>تحديد {ln}</span>
                </button>
              ))}
              {affectedDoorIds.length > 0 && (
                <button
                  type="button"
                  onClick={onClearDoorSelection}
                  className="rounded-xl border border-stone-300 px-2.5 py-1 font-bold text-stone-500 hover:border-rose-400 hover:text-rose-700 dark:border-stone-700"
                >
                  إلغاء التحديد
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {doors.map((d) => {
            const isSelected = affectedDoorIds.includes(d.doorId);
            const isFocused = focusedDoorId === d.doorId;
            const stMeta = REVISION_DOOR_STATUS_META[d.status];
            return (
              <div
                key={d.doorId}
                data-testid={`rev-door-card-${d.doorId}`}
                className={`rounded-2xl border p-3 text-xs transition ${
                  isSelected
                    ? isFocused
                      ? "border-[#0E6B4E] bg-emerald-50/70 ring-2 ring-[#0E6B4E]/35 dark:bg-emerald-950/35"
                      : "border-[#0E6B4E] bg-emerald-50/40 dark:bg-emerald-950/20"
                    : softBox
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-testid={`toggle-door-${d.doorId}`}
                    disabled={!editable}
                    onClick={() => onToggleDoorSelection(d.doorId)}
                    className="inline-flex items-center gap-1.5 font-mono font-black disabled:cursor-default"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-4 w-4 text-[#0E6B4E]" />
                    ) : (
                      <Square className="h-4 w-4 text-stone-400" />
                    )}
                    <span dir="ltr">{d.doorId}</span>
                  </button>

                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${stMeta.badgeClass}`}
                  >
                    {stMeta.labelAr}
                  </span>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-stone-500">
                  <span>
                    {d.lineId} · {d.configuration.model} ·{" "}
                    {CPQ_COLORS[d.configuration.color].nameAr}
                  </span>
                  <span dir="ltr" className="font-mono font-bold">
                    {d.configuration.openingWidthMm}×{d.configuration.openingHeightMm}
                  </span>
                </div>

                <div className="mt-1 flex items-center justify-between text-[10.5px]">
                  <span className="text-stone-500">
                    المحطة: <strong>{stationLabel(d.currentStation)}</strong>
                  </span>
                  {isSelected && (
                    <button
                      type="button"
                      data-testid={`focus-door-${d.doorId}`}
                      onClick={() => onFocusDoor(d.doorId)}
                      className={`font-extrabold ${
                        isFocused ? "text-[#0E6B4E] underline" : "text-[#B87A3D] hover:underline"
                      }`}
                    >
                      {isFocused ? "معروض بالمقارنة" : "معاينة / تحرير"}
                    </button>
                  )}
                </div>

                {isSelected && d.status === "READY" && (
                  <div className="mt-1.5 flex items-center gap-1 rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-950">
                    <AlertTriangle className="h-3 w-3 shrink-0" />
                    <span>باب جاهز — يتطلب معالجة خاصة</span>
                  </div>
                )}

                {isSelected && d.status === "IN_STATION" && editable && (
                  <div className="mt-1.5 rounded-lg bg-sky-100 px-2 py-1 text-[10px] font-bold text-sky-900">
                    مرشح للإيقاف المؤقت عند التقديم
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Interactive Configuration Editor (Screen 03 compatible!) */}
      <section
        data-testid="revision-spec-editor"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3 dark:border-stone-800">
          <div className="flex items-center gap-2 text-sm font-black">
            {editable ? (
              <Edit3 className="h-4 w-4 text-[#0E6B4E]" />
            ) : (
              <Lock className="h-4 w-4 text-stone-400" />
            )}
            <span>
              محرر المواصفات المقترحة —{" "}
              <span dir="ltr" className="font-mono text-[#0E6B4E]">
                {focusedDoorId}
              </span>
            </span>
          </div>

          {editable && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-300 px-2.5 py-1 text-[11px] font-bold dark:border-stone-700">
                <input
                  type="checkbox"
                  checked={applyToAllSelected}
                  onChange={(e) => onToggleApplyToAll(e.target.checked)}
                />
                <span>تطبيق التعديل على جميع الأبواب المختارة ({affectedDoorIds.length})</span>
              </label>

              <button
                type="button"
                onClick={onResetProposedToApproved}
                className="rounded-xl border border-stone-300 px-2.5 py-1 text-[11px] font-bold hover:border-amber-500 dark:border-stone-700"
              >
                إرجاع للأصل
              </button>

              <button
                type="button"
                data-testid="save-draft-revision-btn"
                disabled={busy}
                onClick={() => void onSaveDraft()}
                className="inline-flex items-center gap-1 rounded-xl bg-[#171412] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-stone-800"
              >
                <Save className="h-3.5 w-3.5 text-[#E5B176]" />
                <span>حفظ المسودة</span>
              </button>
            </div>
          )}
        </div>

        {/* Mandatory Reason Field */}
        <div className="mt-3 text-xs">
          <label className="font-extrabold">سبب المراجعة الهندسية (إلزامي):</label>
          <input
            type="text"
            disabled={!editable}
            value={reasonAr}
            onChange={(e) => onReasonChange(e.target.value)}
            data-testid="revision-reason-editor-input"
            placeholder="مثال: اكتشاف فرق في عرض فتحة المجلس بالموقع من 900 مم إلى 1000 مم..."
            className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold outline-none focus:border-[#0E6B4E] disabled:opacity-70 ${inputCls}`}
          />
        </div>

        {/* Editable Dimensions + Model + Color + Hardware Grid */}
        <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {/* Width */}
          <div>
            <label className="font-bold text-stone-500">عرض الفتحة (600–1200 مم)</label>
            <input
              type="number"
              dir="ltr"
              disabled={!editable}
              value={afterConfig.openingWidthMm}
              data-testid="edit-width-input"
              onChange={(e) => onPatchConfig({ openingWidthMm: Number(e.target.value) })}
              className={`mt-1 w-full rounded-xl border px-3 py-2 font-mono text-xs font-black outline-none focus:border-[#0E6B4E] disabled:opacity-70 ${inputCls}`}
            />
          </div>

          {/* Height */}
          <div>
            <label className="font-bold text-stone-500">ارتفاع الفتحة (1900–2600 مم)</label>
            <input
              type="number"
              dir="ltr"
              disabled={!editable}
              value={afterConfig.openingHeightMm}
              data-testid="edit-height-input"
              onChange={(e) => onPatchConfig({ openingHeightMm: Number(e.target.value) })}
              className={`mt-1 w-full rounded-xl border px-3 py-2 font-mono text-xs font-black outline-none focus:border-[#0E6B4E] disabled:opacity-70 ${inputCls}`}
            />
          </div>

          {/* Wall Thickness */}
          <div>
            <label className="font-bold text-stone-500">سماكة الجدار (1–250 مم)</label>
            <input
              type="number"
              dir="ltr"
              disabled={!editable}
              value={afterConfig.wallThicknessMm}
              data-testid="edit-wall-input"
              onChange={(e) => onPatchConfig({ wallThicknessMm: Number(e.target.value) })}
              className={`mt-1 w-full rounded-xl border px-3 py-2 font-mono text-xs font-black outline-none focus:border-[#0E6B4E] disabled:opacity-70 ${inputCls}`}
            />
          </div>

          {/* Model */}
          <div>
            <label className="font-bold text-stone-500">الموديل</label>
            <select
              disabled={!editable}
              value={afterConfig.model}
              data-testid="edit-model-select"
              onChange={(e) =>
                onPatchConfig({ model: e.target.value as DoorConfiguration["model"] })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              {CPQ_MODEL_LIST.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.nameAr} ({m.code})
                </option>
              ))}
            </select>
          </div>

          {/* Color */}
          <div>
            <label className="font-bold text-stone-500">اللون والتشطيب</label>
            <select
              disabled={!editable}
              value={afterConfig.color}
              data-testid="edit-color-select"
              onChange={(e) =>
                onPatchConfig({ color: e.target.value as DoorConfiguration["color"] })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              {CPQ_COLOR_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.nameAr}
                </option>
              ))}
            </select>
          </div>

          {/* Lock */}
          <div>
            <label className="font-bold text-stone-500">نوع القفل</label>
            <select
              disabled={!editable}
              value={afterConfig.lockType}
              data-testid="edit-lock-select"
              onChange={(e) =>
                onPatchConfig({ lockType: e.target.value as DoorConfiguration["lockType"] })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              {CPQ_LOCK_LIST.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nameAr}
                </option>
              ))}
            </select>
          </div>

          {/* Hinge & Swing */}
          <div>
            <label className="font-bold text-stone-500">جهة المفصلات</label>
            <select
              disabled={!editable}
              value={afterConfig.hingeSide}
              onChange={(e) =>
                onPatchConfig({ hingeSide: e.target.value as DoorConfiguration["hingeSide"] })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              <option value="right">يمين</option>
              <option value="left">يسار</option>
            </select>
          </div>

          <div>
            <label className="font-bold text-stone-500">اتجاه الفتح</label>
            <select
              disabled={!editable}
              value={afterConfig.swingDirection}
              onChange={(e) =>
                onPatchConfig({
                  swingDirection: e.target.value as DoorConfiguration["swingDirection"],
                })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              <option value="push">دفع (للداخل)</option>
              <option value="pull">سحب (للخارج)</option>
            </select>
          </div>

          {/* Architrave */}
          <div>
            <label className="font-bold text-stone-500">البراويز</label>
            <select
              disabled={!editable}
              value={afterConfig.architraveOption}
              onChange={(e) =>
                onPatchConfig({
                  architraveOption: e.target.value as DoorConfiguration["architraveOption"],
                })
              }
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-xs font-bold disabled:opacity-70 ${inputCls}`}
            >
              <option value="both_sides">برواز من الجهتين</option>
              <option value="one_side">برواز من جهة واحدة</option>
              <option value="none">بدون برواز</option>
            </select>
          </div>
        </div>
      </section>

      {/* 3. Interactive Specification Diff Table */}
      <section
        data-testid="spec-diff-table-section"
        className={`rounded-3xl border p-4 shadow-sm sm:p-5 ${cardCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <Sliders className="h-4 w-4 text-[#B87A3D]" />
            <span>جدول فروقات المواصفات ({diffs.length} خاصية متغيرة)</span>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold">
            <input
              type="checkbox"
              checked={showAllSpecsInTable}
              onChange={(e) => setShowAllSpecsInTable(e.target.checked)}
            />
            <span>عرض جميع المواصفات (10)</span>
          </label>
        </div>

        {allSpecRows.length === 0 ? (
          <div className={`mt-3 rounded-2xl border p-4 text-center text-xs text-stone-500 ${softBox}`}>
            لا توجد فروقات مسجلة حتى الآن — عدّل خاصية في محرر المواصفات أعلاه لمشاهدة الفرق الفوري.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-right text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[11px] text-stone-500 dark:border-stone-800">
                  <th className="py-2 pl-2 font-bold">الخاصية</th>
                  <th className="px-2 py-2 font-bold">القيمة المعتمدة (قبل)</th>
                  <th className="px-2 py-2 font-bold">القيمة المقترحة (بعد)</th>
                  <th className="py-2 pr-2 font-bold">الأثر الفني</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/70 dark:divide-stone-800">
                {allSpecRows.map((row) => (
                  <tr
                    key={row.key}
                    data-testid={`diff-row-${row.key}`}
                    onClick={() => onHighlightZone(row.changed ? row.svgZone : null)}
                    className={
                      row.changed
                        ? "cursor-pointer bg-emerald-50/55 hover:bg-emerald-50 dark:bg-emerald-950/25"
                        : ""
                    }
                  >
                    <td className="py-2.5 pl-2 font-extrabold">{row.labelAr}</td>
                    <td className="px-2 py-2.5">
                      {row.changed ? (
                        <span className="text-rose-700 line-through dark:text-rose-400">
                          {row.beforeAr}
                        </span>
                      ) : (
                        <span className="text-stone-500">{row.beforeAr}</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      {row.changed ? (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 font-black text-emerald-950">
                          {row.afterAr}
                        </span>
                      ) : (
                        <span className="text-stone-500">{row.afterAr}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-2 text-[11px] text-stone-600 dark:text-stone-300">
                      {row.impactAr}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
