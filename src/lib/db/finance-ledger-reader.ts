import { computePaymentsModel } from "@/domain/payments/engine";
import type { ComputedOrderFinancials } from "@/domain/payments/types";
import { getPaymentsWorkspace } from "./payments-service";

/**
 * P0-3: Authoritative read model for order money across the platform.
 *
 * Every screen that prints or displays confirmed / pending / unpaid amounts must read
 * them from here — i.e. from Screen 15's `FinancePaymentRecord` ledger, allocations and
 * documented adjustments — and never from denormalized JSON projections such as
 * `OrderDetailRecord.paymentsJson`, which can drift after partial syncs or demo resets.
 */
export async function loadFinanceLedgerByOrder(): Promise<Map<string, ComputedOrderFinancials>> {
  const ws = await getPaymentsWorkspace("factory_manager");
  const model = computePaymentsModel({
    orders: ws.orders,
    billingParties: ws.billingParties,
    payments: ws.payments,
    allocations: ws.allocations,
    adjustments: ws.adjustments,
    reminders: ws.reminders,
    config: ws.config,
    nowMs: Date.now(),
  });
  return new Map(model.orderFinancials.map((ofin) => [ofin.order.orderCode, ofin]));
}
