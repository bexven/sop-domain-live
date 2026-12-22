import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { SHIPPING_METHOD_LABELS, shippingFromWeight, type ShippingMethodKey } from "@/lib/domain/margin";
import { shipmentFromOrder, shippingStatus } from "@/lib/domain/shipments";
import { ActionError } from "../action";
import type { Tx } from "../db";
import { logEvents } from "./events";
import { settingsRateFor } from "./product-helpers";

/** Orders and shipments share these: prices and payments. */

const day = (d: Date) => d.toISOString().slice(0, 10);
export const dayDate = (d: string) => new Date(`${d}T00:00:00Z`);
export const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

export function checkPaidOn(paidOn: string) {
  if (paidOn > todayDhaka()) throw new ActionError("The payment date is in the future. Record a payment once it's made.");
}

type OrderFields = {
  name: string;
  quantity: number;
  buyingPriceBdt: string;
  weightKg: string;
  shippingMethod: ShippingMethodKey;
  sellingPriceBdt: string;
  orderedOn: string;
  note: string | null;
};
type KeptRate = { shippingRatePerKgBdt: { toString(): string } | null; shippingMethod: ShippingMethodKey | null } | null;

/** An order's data: shipping = weight × the method's rate per kg. It keeps its own rate while the method stays the same. */
export async function orderData(tx: Tx, fields: OrderFields, existing: KeptRate) {
  const settings = await tx.settings.findUnique({ where: { id: 1 } });
  const rate =
    existing?.shippingRatePerKgBdt && existing.shippingMethod === fields.shippingMethod
      ? existing.shippingRatePerKgBdt.toString()
      : settingsRateFor(fields.shippingMethod, settings);
  const shipping = shippingFromWeight(fields.weightKg, rate);
  if (!rate || !shipping) {
    throw new ActionError(`An Admin needs to set the ${SHIPPING_METHOD_LABELS[fields.shippingMethod].toLowerCase()} shipping rate per kg in Settings first.`);
  }
  return {
    courierChargePct: settings?.courierChargePct ?? null,
    data: { ...fields, orderedOn: dayDate(fields.orderedOn), shippingRatePerKgBdt: rate, shippingCostBdt: shipping },
    /** What it fills in on its shipment. */
    forShipment: shipmentFromOrder({ ...fields, shippingCostBdt: shipping }),
  };
}

/** Adds an order to the product (its shipment is created by the caller). */
export async function createOrder(tx: Tx, userId: string, p: { id: string; courierChargePct: Prisma.Decimal }, fields: OrderFields) {
  const { data, courierChargePct, forShipment } = await orderData(tx, fields, null);
  const last = await tx.productOrder.aggregate({ where: { productId: p.id }, _max: { number: true } });
  const order = await tx.productOrder.create({
    data: { ...data, productId: p.id, number: (last._max.number ?? 0) + 1, createdById: userId, courierChargePct: courierChargePct ?? p.courierChargePct },
  });
  await logEvents(tx, [{ type: "ORDER_CREATED", actorId: userId, productId: p.id, data: { number: order.number, name: fields.name, quantity: fields.quantity } }]);
  return { order, forShipment };
}

/** Loads a shipment and holds it until the transaction ends, so two people can't pay or edit it at once. */
export async function lockShipment(tx: Tx, id: string, productId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Shipment" WHERE "id" = ${id} FOR UPDATE`;
  const s = await tx.shipment.findUnique({ where: { id }, include: { payments: { orderBy: [{ paidOn: "asc" }, { createdAt: "asc" }] } } });
  // The product is checked against the person's brand access (defineAction), so it must be the shipment's own.
  if (!s || s.productId !== productId) return null;
  const costBdt = s.shippingCostBdt?.toString() ?? null;
  const payments = s.payments.map((p) => ({ id: p.id, amountBdt: p.amountBdt.toString(), paidOn: day(p.paidOn) }));
  return { ...s, costBdt, payments, shipping: shippingStatus(costBdt, payments, s.shippingPaid) };
}

/** Keeps the shipment's paid tick and day in step with its payments; returns what's paid and due now. */
export async function syncShipping(tx: Tx, id: string, productId: string) {
  const s = (await lockShipment(tx, id, productId))!;
  if (s.costBdt === null) return s.shipping;
  const paid = s.shipping.state === "paid";
  const last = s.payments.at(-1)?.paidOn;
  await tx.shipment.update({ where: { id }, data: { shippingPaid: paid, shippingPaidOn: paid && last ? dayDate(last) : null } });
  return s.shipping;
}
