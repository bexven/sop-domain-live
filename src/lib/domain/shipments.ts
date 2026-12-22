import Decimal from "decimal.js";
import { billStatus, type BillState } from "./installments";

/** Shipment Management (pure rules). Dates are Dhaka days "YYYY-MM-DD". */

export type ShipmentState = "arrived" | "late" | "in_transit" | "ordered";

export const SHIPMENT_STATE_LABELS: Record<ShipmentState, string> = {
  arrived: "Arrived at warehouse",
  late: "Late",
  in_transit: "On the way",
  ordered: "Ordered",
};

type Shipping = { state: BillState; paidBdt: string; dueBdt: string };
type ShipmentLike = { arrived: boolean; estimatedDeliveryOn: string | null; shipping: Shipping };

/** What's paid and due on the shipping cost. Without a cost there's nothing to count, so the old paid tick decides. */
export function shippingStatus(costBdt: string | null, payments: { amountBdt: string }[], paidTick: boolean): Shipping {
  if (costBdt === null) return { state: paidTick ? "paid" : "unpaid", paidBdt: "0.00", dueBdt: "0.00" };
  return billStatus(costBdt, payments);
}

/** Arrived wins; otherwise late once the estimated day has passed; on the way while an ETA is set; else just ordered. */
export function shipmentState(s: Pick<ShipmentLike, "arrived" | "estimatedDeliveryOn">, todayDhaka: string): ShipmentState {
  if (s.arrived) return "arrived";
  if (s.estimatedDeliveryOn && s.estimatedDeliveryOn < todayDhaka) return "late";
  if (s.estimatedDeliveryOn) return "in_transit";
  return "ordered";
}

export type ShipmentFilter = "all" | "incoming" | "unpaid" | "arrived";

export function matchesFilter(s: ShipmentLike, f: ShipmentFilter): boolean {
  if (f === "incoming") return !s.arrived;
  if (f === "unpaid") return s.shipping.state !== "paid";
  if (f === "arrived") return s.arrived;
  return true;
}

/** Header numbers: on the way (and late), shipping due and paid (count + BDT, part payments included), arrived, all. */
export function shipmentTotals(list: ShipmentLike[], todayDhaka: string) {
  let unpaidCost = new Decimal(0);
  let paidCost = new Decimal(0);
  let unpaid = 0;
  let paid = 0;
  let incoming = 0;
  let late = 0;
  let arrived = 0;
  for (const s of list) {
    if (s.arrived) arrived++;
    else {
      incoming++;
      if (shipmentState(s, todayDhaka) === "late") late++;
    }
    paidCost = paidCost.plus(s.shipping.paidBdt);
    unpaidCost = unpaidCost.plus(s.shipping.dueBdt);
    if (s.shipping.state === "paid") paid++;
    else unpaid++;
  }
  return { total: list.length, incoming, late, arrived, unpaid, unpaidCostBdt: unpaidCost.toFixed(2), paid, paidCostBdt: paidCost.toFixed(2) };
}

/**
 * The day a flag was ticked: keep the typed / earlier day while it stays ticked, today when it is ticked now,
 * nothing once it is unticked.
 */
export function flagDay(on: boolean, typed: string | null, earlier: string | null, todayDhaka: string): string | null {
  if (!on) return null;
  return typed ?? earlier ?? todayDhaka;
}

/** A restock starts from the previous shipment: same product, vendor, quantity and weight; new dates, nothing paid, not arrived. */
export function reorderDraft(
  prev: { productId: string; vendorId: string | null; quantity: number; totalWeightKg: string | null },
  todayDhaka: string,
) {
  return {
    productId: prev.productId,
    vendorId: prev.vendorId,
    quantity: prev.quantity,
    totalWeightKg: prev.totalWeightKg,
    orderedOn: todayDhaka,
    estimatedDeliveryOn: null as string | null,
    shippingCostBdt: null as string | null,
    arrived: false,
  };
}

export function shipmentRef(n: number): string {
  return `S-${n}`;
}

type OrderLike = { name: string; quantity: number; weightKg: string | null; shippingCostBdt: string; orderedOn: string };
export type FromOrder = { quantity: number; totalWeightKg: string | null; shippingCostBdt: string; orderedOn: string; note: string };

/** What an order fills in on its shipment: weight and shipping per unit × quantity. */
export function shipmentFromOrder(o: OrderLike): FromOrder {
  return {
    quantity: o.quantity,
    totalWeightKg: o.weightKg === null ? null : new Decimal(o.weightKg).times(o.quantity).toDecimalPlaces(3).toString(),
    shippingCostBdt: new Decimal(o.shippingCostBdt).times(o.quantity).toDecimalPlaces(2).toString(),
    orderedOn: o.orderedOn,
    note: `From order “${o.name}”`,
  };
}

const FROM_ORDER_LABELS = { quantity: "quantity", totalWeightKg: "weight", shippingCostBdt: "shipping cost", orderedOn: "order date", note: "note" } as const;

/**
 * An edited order updates its shipment, field by field. A field someone changed on the shipment by hand
 * (it no longer matches what the order filled in) is left alone, and so is a cost below what's already paid.
 */
export function syncFromOrder(
  current: { quantity: number; totalWeightKg: string | null; shippingCostBdt: string | null; orderedOn: string; note: string | null },
  before: FromOrder,
  after: FromOrder,
  paidBdt: string,
): { changes: Partial<FromOrder>; kept: string[] } {
  const same = (a: string | number | null, b: string | number | null, numeric: boolean) =>
    a === null || b === null ? a === b : numeric ? new Decimal(a).eq(b) : a === b;
  const changes: Partial<FromOrder> = {};
  const kept: string[] = [];
  for (const k of ["quantity", "totalWeightKg", "shippingCostBdt", "orderedOn", "note"] as const) {
    const numeric = k !== "orderedOn" && k !== "note";
    if (same(before[k], after[k], numeric) || same(current[k], after[k], numeric)) continue;
    const byHand = !same(current[k], before[k], numeric);
    const belowPaid = k === "shippingCostBdt" && new Decimal(after.shippingCostBdt).lt(paidBdt);
    if (byHand || belowPaid) {
      if (k !== "note") kept.push(FROM_ORDER_LABELS[k]);
    } else Object.assign(changes, { [k]: after[k] });
  }
  return { changes, kept };
}

/** The "late" alert: once per estimated day, from 10:00 on the day after it (nobody is woken at midnight). */
export function lateAlertDue(s: { arrived: boolean; estimatedDeliveryOn: string | null; lateNotifiedAt: Date | null }, now: Date): boolean {
  if (s.arrived || !s.estimatedDeliveryOn || s.lateNotifiedAt) return false;
  return now.getTime() >= new Date(`${s.estimatedDeliveryOn}T10:00:00+06:00`).getTime() + 24 * 3_600_000;
}

/** Asked before deleting. The order on the product page is a separate record and stays. */
export function deleteShipmentQuestion(s: { number: number; product: { name: string }; productOrder: { number: number; name: string | null } | null }): string {
  const order = s.productOrder ? ` The order “${s.productOrder.name ?? `Order #${s.productOrder.number}`}” stays on the product page.` : "";
  return `Delete shipment ${shipmentRef(s.number)} (${s.product.name})? This can't be undone.${order}`;
}
