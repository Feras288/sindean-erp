"use client";

import React, { useState } from "react";
import { AlertTriangle, Clock, GripVertical, Lock } from "lucide-react";
import { formatSarFromHalala } from "@/domain/cpq/config";
import {
  formatRiyadhShortDate,
  ORDER_STATUS_LIST,
} from "@/domain/orders/constants";
import { evaluateKanbanDropAttempt } from "@/domain/orders/engine";
import type {
  EnrichedManagedOrder,
  KanbanDropResult,
  ManagedOrderStatus,
} from "@/domain/orders/types";

interface OrdersKanbanViewProps {
  orders: EnrichedManagedOrder[];
  onOpenPreview: (order: EnrichedManagedOrder) => void;
  onKanbanDropRejected: (result: KanbanDropResult) => void;
  darkMode: boolean;
}

export function OrdersKanbanView({
  orders,
  onOpenPreview,
  onKanbanDropRejected,
  darkMode,
}: OrdersKanbanViewProps) {
  const [groupFilter, setGroupFilter] = useState<
    "all" | "pre_approval" | "execution" | "terminal"
  >("all");
  const [draggingOrderId, setDraggingOrderId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<ManagedOrderStatus | null>(
    null
  );
  const [bouncedOrderId, setBouncedOrderId] = useState<string | null>(null);

  const visibleColumns = ORDER_STATUS_LIST.filter(
    (col) => groupFilter === "all" || col.group === groupFilter
  );

  const byStatus = new Map<ManagedOrderStatus, EnrichedManagedOrder[]>();
  for (const col of ORDER_STATUS_LIST) byStatus.set(col.code, []);
  for (const o of orders) {
    byStatus.get(o.status)?.push(o);
  }

  const handleDropOnColumn = (targetStatus: ManagedOrderStatus) => {
    setDragOverStatus(null);
    if (!draggingOrderId) return;
    const dragged = orders.find((o) => o.id === draggingOrderId);
    setDraggingOrderId(null);
    if (!dragged) return;

    // STRICTLY READ-ONLY KANBAN: NEVER mutates order status — bounces card back with rule explanation!
    const result = evaluateKanbanDropAttempt(dragged, targetStatus);
    setBouncedOrderId(dragged.id);
    setTimeout(() => setBouncedOrderId(null), 900);
    onKanbanDropRejected(result);
  };

  return (
    <div className="space-y-3" data-testid="orders-kanban-view">
      {/* Read-Only Governance Bar + Visual Stage Group Switcher */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs ${
          darkMode
            ? "border-stone-800 bg-[#1C1917] text-stone-300"
            : "border-[#E5DDD0] bg-white text-stone-700"
        }`}
      >
        <div className="flex items-center gap-2 font-bold text-[#99612B] dark:text-[#D19A5E]">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            لوحة الكانبان للعرض والمتابعة فقط — لا يُسمح بتغيير حالات الطلبات عبر السحب والإفلات
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "جميع المراحل (11)" },
              { id: "pre_approval", label: "ما قبل الاعتماد (5)" },
              { id: "execution", label: "التنفيذ والجاهزية (3)" },
              { id: "terminal", label: "الختامية (3)" },
            ] as const
          ).map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroupFilter(g.id)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                groupFilter === g.id
                  ? "border-[#171412] bg-[#171412] text-white"
                  : darkMode
                    ? "border-stone-700 bg-stone-900 text-stone-300"
                    : "border-[#D8CEC0] bg-[#FAF8F5] text-stone-700"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontally Scrollable Columns Container (contained inside workspace!) */}
      <div className="flex gap-3 overflow-x-auto pb-3">
        {visibleColumns.map((col) => {
          const colOrders = byStatus.get(col.code) ?? [];
          const isDropTarget = dragOverStatus === col.code;

          return (
            <div
              key={col.code}
              data-testid={`kanban-col-${col.code}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverStatus(col.code);
              }}
              onDragLeave={() => {
                if (dragOverStatus === col.code) setDragOverStatus(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOnColumn(col.code);
              }}
              className={`flex w-72 shrink-0 flex-col rounded-2xl border transition ${
                isDropTarget
                  ? "border-amber-500 ring-2 ring-amber-400/50"
                  : darkMode
                    ? "border-stone-800 bg-[#1C1917]"
                    : "border-[#E5DDD0] bg-[#FAF8F5]"
              }`}
            >
              {/* Column Header */}
              <div className="flex items-center justify-between border-b border-stone-200 px-3.5 py-3 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${col.dotClass}`} />
                  <h3 className="text-xs font-black">{col.labelAr}</h3>
                </div>
                <span className="rounded-full bg-black/5 px-2 py-0.5 font-mono text-[11px] font-extrabold dark:bg-white/10">
                  {colOrders.length}
                </span>
              </div>

              {/* Cards Stack */}
              <div className="flex-1 space-y-2.5 p-2.5">
                {colOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-stone-300/70 py-6 text-center text-[11px] text-stone-400 dark:border-stone-700">
                    لا توجد طلبات
                  </div>
                ) : (
                  colOrders.map((o) => {
                    const isBouncing = bouncedOrderId === o.id;
                    return (
                      <div
                        key={o.id}
                        draggable
                        data-testid={`kanban-card-${o.orderCode}`}
                        onDragStart={() => setDraggingOrderId(o.id)}
                        onDragEnd={() => {
                          setDraggingOrderId(null);
                          setDragOverStatus(null);
                        }}
                        onClick={() => onOpenPreview(o)}
                        className={`cursor-pointer rounded-xl border p-3 text-xs shadow-2xs transition ${
                          isBouncing
                            ? "border-rose-500 ring-2 ring-rose-400 motion-safe:animate-bounce"
                            : darkMode
                              ? "border-stone-800 bg-stone-900 hover:border-[#B87A3D]"
                              : "border-[#E5DDD0] bg-white hover:border-[#B87A3D]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span dir="ltr" className="font-mono font-black">
                            {o.orderCode}
                          </span>
                          <GripVertical
                            className="hidden h-3.5 w-3.5 text-stone-400 md:block"
                            aria-hidden="true"
                          />
                        </div>

                        <div className="mt-1 font-bold">{o.customerName}</div>
                        <div className="mt-0.5 text-[10.5px] text-stone-500">
                          {o.totalDoors} باباً · التسليم:{" "}
                          <span
                            className={
                              o.metrics.isOverdue ? "font-bold text-rose-600" : ""
                            }
                          >
                            {formatRiyadhShortDate(o.deliveryDate)}
                          </span>
                        </div>

                        {/* Progress bar when production started or ready */}
                        {(o.status === "IN_PRODUCTION" || o.status === "READY") && (
                          <div className="mt-2">
                            <div className="flex justify-between text-[10px]">
                              <span>
                                {o.metrics.readyDoors} / {o.totalDoors} جاهز
                              </span>
                              <span className="font-mono">{o.metrics.readinessPct}%</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800">
                              <div
                                className="h-full bg-[#0E6B4E]"
                                style={{ width: `${o.metrics.readinessPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-stone-200/70 pt-2 dark:border-stone-800">
                          <span dir="ltr" className="font-mono text-[11px] font-extrabold text-[#0E6B4E]">
                            {formatSarFromHalala(o.metrics.outstandingBalanceHalala)}
                          </span>

                          <div className="flex flex-wrap gap-1">
                            {o.metrics.isOverdue && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[9.5px] font-extrabold text-rose-900">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                متأخر
                              </span>
                            )}
                            {o.metrics.isStagnant && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-200 px-1.5 py-0.5 text-[9.5px] font-extrabold text-amber-950">
                                <Clock className="h-2.5 w-2.5" />
                                راكد
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
