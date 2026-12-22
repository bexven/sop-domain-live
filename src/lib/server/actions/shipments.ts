"use server";

import { revalidatePath } from "next/cache";
import Decimal from "decimal.js";
import { billEditError, paymentError } from "@/lib/domain/installments";
import { addOrderError } from "@/lib/domain/orders";
import { can } from "@/lib/domain/permissions";
import { flagDay, shipmentRef } from "@/lib/domain/shipments";
import { formatBdt } from "@/lib/format";
import { listingSchema, shipmentArrivedSchema, shipmentIdSchema, shipmentPaymentIdSchema, shipmentPaymentSchema, shipmentSchema, vendorSchema } from "@/lib/validation/shipments";
import { ActionError, defineAction } from "../action";
import { db } from "../db";
import { logEvents } from "../services/events";
import { createRunningProduct } from "../services/running-product";
import { checkPaidOn, createOrder, dayDate as toDate, lockShipment, syncShipping, todayDhaka } from "../services/supply";
import { notifySupply } from "../services/supply-alerts";

function revalidate() {
  revalidatePath("/shipments");
  revalidatePath("/orders");
  revalidatePath("/products/[id]", "page");
}

const dayDate = (d: string | null) => (d ? toDate(d) : null);
const dayString = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const arrivedMessage = (s: { number: number; quantity: number }, productName: string, by: string) =>
  `📦 ${shipmentRef(s.number)} arrived at our warehouse: ${s.quantity.toLocaleString("en-IN")} × ${productName} (marked by ${by})`;

/**
 * Add, edit or re-order a shipment. A re-order is a new record linked to the same product and to the earlier
 * shipment; with `order` it's also added to the product's orders, so it counts in the totals and profit there.
 */
export const saveShipmentAction = defineAction({
  capability: "shipments.manage",
  schema: shipmentSchema,
  run: async ({ shipmentId, productId, vendorId, reorderOfId, arrived, order, paidAmount, paidOn, ...f }, { user }) => {
    if (order && !can(user, "orders.manage")) throw new ActionError("You don't have permission to add orders. Untick “Add to the product's orders”.");
    const message = await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) throw new ActionError("Pick a product.");
      if (vendorId && !(await tx.shippingVendor.findUnique({ where: { id: vendorId } }))) throw new ActionError("Pick a vendor.");
      const data = {
        productId,
        vendorId,
        orderedBy: f.orderedBy,
        orderedOn: toDate(f.orderedOn),
        totalWeightKg: f.totalWeightKg,
        quantity: f.quantity,
        shippingCostBdt: f.shippingCostBdt,
        estimatedDeliveryOn: dayDate(f.estimatedDeliveryOn),
        note: f.note,
      };
      const today = todayDhaka();
      if (shipmentId) {
        const existing = await lockShipment(tx, shipmentId, productId);
        if (!existing) throw new ActionError("That shipment no longer exists.");
        const err = existing.payments.length ? billEditError(f.shippingCostBdt ?? "0", existing.payments) : null;
        if (err) throw new ActionError(err);
        // Ticked paid before a cost was known: the cost entered now was already paid.
        if (existing.costBdt === null && existing.shippingPaid && Number(f.shippingCostBdt) > 0) {
          await tx.shipmentPayment.create({ data: { shipmentId, amountBdt: f.shippingCostBdt!, paidOn: existing.shippingPaidOn ?? toDate(today), createdById: user.id } });
        }
        await tx.shipment.update({
          where: { id: shipmentId },
          data: {
            ...data,
            arrived,
            arrivedAt: arrived ? (existing.arrivedAt ?? new Date()) : null,
            arrivedOn: dayDate(flagDay(arrived, f.arrivedOn, dayString(existing.arrivedOn), today)),
            // A new estimated day can be late again.
            ...(dayString(existing.estimatedDeliveryOn) === f.estimatedDeliveryOn ? {} : { lateNotifiedAt: null }),
          },
        });
        await syncShipping(tx, shipmentId, productId);
        if (arrived && !existing.arrived) {
          await notifySupply(tx, user.id, product, arrivedMessage({ number: existing.number, quantity: f.quantity }, product.name, user.name), { supplyChain: true, toShipments: true });
        }
        return `${shipmentRef(existing.number)} saved`;
      }
      if (reorderOfId) {
        const prev = await tx.shipment.findUnique({ where: { id: reorderOfId } });
        if (!prev || prev.productId !== productId) throw new ActionError("The earlier shipment no longer exists.");
      }
      let productOrderId: string | null = null;
      if (order) {
        const err = addOrderError(product);
        if (err) throw new ActionError(err);
        const perUnit = f.totalWeightKg ? new Decimal(f.totalWeightKg).div(f.quantity).toDecimalPlaces(3) : null;
        if (!perUnit || perUnit.lte(0)) throw new ActionError("Enter the total weight, so the order's shipping per unit can be worked out.");
        const made = await createOrder(tx, user.id, product, { ...order, quantity: f.quantity, weightKg: perUnit.toString(), orderedOn: f.orderedOn, note: f.note });
        productOrderId = made.order.id;
        data.shippingCostBdt ??= made.forShipment.shippingCostBdt;
        data.note ??= made.forShipment.note;
      }
      const created = await tx.shipment.create({
        data: {
          ...data,
          productOrderId,
          reorderOfId,
          arrived,
          arrivedAt: arrived ? new Date() : null,
          arrivedOn: dayDate(flagDay(arrived, f.arrivedOn, null, today)),
          createdById: user.id,
        },
      });
      if (Number(paidAmount) > 0) {
        if (!data.shippingCostBdt) throw new ActionError("Enter the shipping cost first, then what was paid.");
        const day = paidOn ?? today;
        checkPaidOn(day);
        const err = paymentError(data.shippingCostBdt, [], paidAmount!);
        if (err) throw new ActionError(err);
        await tx.shipmentPayment.create({ data: { shipmentId: created.id, amountBdt: paidAmount!, paidOn: toDate(day), createdById: user.id } });
      }
      await syncShipping(tx, created.id, productId);
      await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { shipment: created.number, reorder: Boolean(reorderOfId) } }]);
      if (order) {
        await notifySupply(tx, user.id, product, `${user.name} re-ordered ${product.name}: “${order.name}” (${f.quantity.toLocaleString("en-IN")} units) · it's in Orders and Shipments`, { supplyChain: true });
      }
      return reorderOfId ? `Re-order ${shipmentRef(created.number)} created${order ? ` and “${order.name}” added to the product's orders` : ""}` : `${shipmentRef(created.number)} added`;
    });
    revalidate();
    return { ok: true, message };
  },
});

/** One tap: arrived at our warehouse (guarded so two people can't flip it at once). Everyone involved is told. */
export const setShipmentArrivedAction = defineAction({
  capability: "shipments.manage",
  schema: shipmentArrivedSchema,
  run: async ({ productId, shipmentId, arrived }, { user }) => {
    const number = await db.$transaction(async (tx) => {
      const s = await tx.shipment.findUnique({ where: { id: shipmentId }, include: { product: { select: { id: true, name: true, mediaBuyerId: true } } } });
      if (!s || s.productId !== productId) throw new ActionError("That shipment no longer exists.");
      const updated = await tx.shipment.updateMany({
        where: { id: shipmentId, arrived: !arrived },
        data: { arrived, arrivedAt: arrived ? new Date() : null, arrivedOn: arrived ? toDate(todayDhaka()) : null },
      });
      if (updated.count !== 1) throw new ActionError("Someone changed this just now. Refresh to see it.");
      if (arrived) await notifySupply(tx, user.id, s.product, arrivedMessage(s, s.product.name, user.name), { supplyChain: true, toShipments: true });
      return s.number;
    });
    revalidate();
    return { ok: true, message: `${shipmentRef(number)}: ${arrived ? "Marked as arrived" : "Marked as not arrived"}` };
  },
});

/** Pay shipping in installments, or correct a payment. */
export const saveShipmentPaymentAction = defineAction({
  capability: "shipments.manage",
  schema: shipmentPaymentSchema,
  run: async ({ productId, shipmentId, paymentId, amount, paidOn, reference, note }, { user }) => {
    checkPaidOn(paidOn);
    const message = await db.$transaction(async (tx) => {
      const s = await lockShipment(tx, shipmentId, productId);
      if (!s) throw new ActionError("That shipment no longer exists.");
      if (s.costBdt === null) throw new ActionError("Enter the shipping cost first (Edit), then what was paid.");
      if (paymentId && !s.payments.some((p) => p.id === paymentId)) throw new ActionError("That payment no longer exists.");
      const err = paymentError(s.costBdt, s.payments.filter((p) => p.id !== paymentId), amount);
      if (err) throw new ActionError(err);
      const data = { amountBdt: amount, paidOn: toDate(paidOn), reference, note };
      if (paymentId) await tx.shipmentPayment.update({ where: { id: paymentId }, data });
      else await tx.shipmentPayment.create({ data: { ...data, shipmentId, createdById: user.id } });
      const now = await syncShipping(tx, shipmentId, productId);
      return now.state === "paid" ? `Shipping for ${shipmentRef(s.number)} is fully paid` : `Payment saved · ${formatBdt(now.dueBdt)} due on ${shipmentRef(s.number)}`;
    });
    revalidate();
    return { ok: true, message };
  },
});

export const deleteShipmentPaymentAction = defineAction({
  capability: "shipments.manage",
  schema: shipmentPaymentIdSchema,
  run: async ({ productId, shipmentId, paymentId }) => {
    const message = await db.$transaction(async (tx) => {
      const s = await lockShipment(tx, shipmentId, productId);
      if (!s || !s.payments.some((p) => p.id === paymentId)) throw new ActionError("That payment no longer exists.");
      await tx.shipmentPayment.delete({ where: { id: paymentId } });
      const now = await syncShipping(tx, shipmentId, productId);
      return `Payment deleted · ${formatBdt(now.dueBdt)} due on ${shipmentRef(s.number)}`;
    });
    revalidate();
    return { ok: true, message };
  },
});

export const deleteShipmentAction = defineAction({
  capability: "shipments.manage",
  schema: shipmentIdSchema,
  run: async ({ productId, shipmentId }, { user }) => {
    const s = await db.$transaction(async (tx) => {
      const row = await tx.shipment.findUnique({ where: { id: shipmentId } });
      if (!row || row.productId !== productId) throw new ActionError("That shipment no longer exists.");
      await tx.shipment.delete({ where: { id: shipmentId } });
      await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { shipment: row.number, deleted: true } }]);
      return row;
    });
    revalidate();
    return { ok: true, message: `${shipmentRef(s.number)} deleted` };
  },
});

export const addVendorAction = defineAction({
  capability: "shipments.manage",
  schema: vendorSchema,
  run: async ({ name }) => {
    const existing = await db.shippingVendor.findFirst({ where: { name: { equals: name, mode: "insensitive" } } });
    const vendor = existing ?? (await db.shippingVendor.create({ data: { name } }));
    revalidate();
    return { ok: true, message: existing ? `${vendor.name} is already on the list` : `${vendor.name} added`, data: { id: vendor.id, name: vendor.name } };
  },
});

/** A product that isn't in the system yet: list it as a running product so the shipment can link to it. */
export const addListingAction = defineAction({
  capability: "shipments.manage",
  schema: listingSchema,
  run: async ({ brandId, name }, { user }) => {
    const id = await db.$transaction((tx) => createRunningProduct(tx, user, { brandId, name }, new Date()));
    revalidatePath("/", "layout");
    return { ok: true, message: `${name} listed as a running product`, data: { id, name } };
  },
});
