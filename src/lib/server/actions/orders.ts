"use server";

import { revalidatePath } from "next/cache";
import { addOrderError, canPlaceTestOrder, moveToOrderingError, orderTitle, SCALE_VERDICT_LABELS } from "@/lib/domain/orders";
import { can } from "@/lib/domain/permissions";
import { shipmentFromOrder, shipmentRef, syncFromOrder } from "@/lib/domain/shipments";
import { confirmTestOrderSchema, deleteOrderSchema, orderSchema, placeTestOrderSchema, productIdSchema, scalingSchema, testOrderIdSchema, testOrderSchema } from "@/lib/validation/orders";
import { ActionError, defineAction } from "../action";
import { db } from "../db";
import { logEvents, notify } from "../services/events";
import { createOrder, dayDate, lockShipment, orderData, syncShipping } from "../services/supply";
import { notifySupply } from "../services/supply-alerts";

function revalidate() {
  revalidatePath("/", "layout");
}

/** A live product performing well in its campaign moves to ordering. */
export const moveToOrderingAction = defineAction({
  capability: "orders.manage",
  schema: productIdSchema,
  run: async ({ productId }, { user }) => {
    await db.$transaction(async (tx) => {
      const p = await tx.product.findUnique({ where: { id: productId } });
      if (!p) throw new ActionError("This product no longer exists.");
      const err = moveToOrderingError(p);
      if (err) throw new ActionError(err);
      const updated = await tx.product.updateMany({ where: { id: productId, orderingSince: null, stage: "LIVE" }, data: { orderingSince: new Date() } });
      if (updated.count !== 1) throw new ActionError("This product changed just now. Refresh and try again.");
      await logEvents(tx, [{ type: "MOVED_TO_ORDERING", actorId: user.id, productId }]);
    });
    revalidate();
    return { ok: true, message: "Moved to ordering · add the first order" };
  },
});

/** Add an order, or correct one. Each order keeps its own prices; its shipment follows (except what was changed there by hand). */
export const saveOrderAction = defineAction({
  capability: "orders.manage",
  schema: orderSchema,
  run: async ({ productId, orderId, ...fields }, { user }) => {
    const extra = await db.$transaction(async (tx) => {
      const p = await tx.product.findUnique({ where: { id: productId } });
      if (!p) throw new ActionError("This product no longer exists.");
      const err = addOrderError(p);
      if (err) throw new ActionError(err);
      if (orderId) {
        const existing = await tx.productOrder.findUnique({ where: { id: orderId }, include: { shipment: { select: { id: true } } } });
        if (!existing || existing.productId !== productId) throw new ActionError("That order no longer exists.");
        const { data, forShipment } = await orderData(tx, fields, existing);
        await tx.productOrder.update({ where: { id: existing.id }, data });
        await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { number: existing.number } }]);
        const s = existing.shipment ? await lockShipment(tx, existing.shipment.id, productId) : null;
        if (!s) return "";
        const before = shipmentFromOrder({
          name: existing.name ?? "",
          quantity: existing.quantity,
          weightKg: existing.weightKg?.toString() ?? null,
          shippingCostBdt: existing.shippingCostBdt.toString(),
          orderedOn: existing.orderedOn.toISOString().slice(0, 10),
        });
        const current = { quantity: s.quantity, totalWeightKg: s.totalWeightKg?.toString() ?? null, shippingCostBdt: s.costBdt, orderedOn: s.orderedOn.toISOString().slice(0, 10), note: s.note };
        const { changes, kept } = syncFromOrder(current, before, forShipment, s.shipping.paidBdt);
        const { orderedOn, ...rest } = changes;
        if (Object.keys(changes).length) {
          await tx.shipment.update({ where: { id: s.id }, data: { ...rest, ...(orderedOn ? { orderedOn: dayDate(orderedOn) } : {}) } });
          await syncShipping(tx, s.id, productId);
        }
        const ref = shipmentRef(s.number);
        return (Object.keys(changes).length ? ` · ${ref} updated too` : "") + (kept.length ? ` · ${ref} keeps its own ${kept.join(" and ")}` : "");
      }
      const { order, forShipment } = await createOrder(tx, user.id, p, fields);
      // Every new order goes to Shipment Management (owner's rule), with the default vendor; Supply Chain adds the rest.
      const vendor = await tx.shippingVendor.findFirst({ where: { isDefault: true, active: true }, select: { id: true } });
      await tx.shipment.create({
        data: { ...forShipment, orderedOn: order.orderedOn, productId, productOrderId: order.id, vendorId: vendor?.id ?? null, orderedBy: user.name, createdById: user.id },
      });
      await notifySupply(tx, user.id, p, `${user.name} added order “${fields.name}” (${fields.quantity.toLocaleString("en-IN")} units) for ${p.name} · it's in Shipments`, { supplyChain: true });
      return "";
    });
    revalidate();
    return { ok: true, message: `“${fields.name}” ${orderId ? "updated" : "added"}${extra}` };
  },
});

/** Deletes an order for good; its shipment goes too only when asked. */
export const deleteOrderAction = defineAction({
  capability: "orders.manage",
  schema: deleteOrderSchema,
  run: async ({ productId, orderId, withShipment }, { user }) => {
    const message = await db.$transaction(async (tx) => {
      const o = await tx.productOrder.findUnique({ where: { id: orderId }, include: { shipment: { select: { id: true, number: true } } } });
      if (!o || o.productId !== productId) throw new ActionError("That order no longer exists.");
      const name = orderTitle(o);
      const gone = withShipment ? o.shipment : null;
      if (gone) await tx.shipment.delete({ where: { id: gone.id } });
      await tx.productOrder.delete({ where: { id: orderId } });
      await logEvents(tx, [
        { type: "ORDER_UPDATED", actorId: user.id, productId, data: { number: o.number, name, deleted: true } },
        ...(gone ? [{ type: "ORDER_UPDATED" as const, actorId: user.id, productId, data: { shipment: gone.number, deleted: true } }] : []),
      ]);
      return `“${name}” deleted${gone ? ` with ${shipmentRef(gone.number)}` : ""}`;
    });
    revalidate();
    return { ok: true, message };
  },
});

export const saveScalingAction = defineAction({
  capability: "orders.manage",
  schema: scalingSchema,
  run: async ({ productId, scalable, scalePlans, scaleNote }, { user }) => {
    await db.$transaction(async (tx) => {
      const p = await tx.product.findUnique({ where: { id: productId } });
      if (!p) throw new ActionError("This product no longer exists.");
      if (!p.orderingSince) throw new ActionError("Move the product to ordering first.");
      await tx.product.update({ where: { id: productId }, data: { scalable, scalePlans: [...new Set(scalePlans)], scaleNote } });
      await logEvents(tx, [
        { type: "SCALING_UPDATED", actorId: user.id, productId, data: { scalable: scalable ? SCALE_VERDICT_LABELS[scalable] : null, plans: scalePlans } },
      ]);
    });
    revalidate();
    return { ok: true, message: "Scaling plan saved" };
  },
});

/** Ask for a test order (a few units to check quality). Admins / Media Buyers / Supply Chain then place it. */
export const saveTestOrderAction = defineAction({
  capability: "orders.manage",
  schema: testOrderSchema,
  run: async ({ productId, testOrderId, name, expectedOn, quality, note }, { user }) => {
    await db.$transaction(async (tx) => {
      const p = await tx.product.findUnique({ where: { id: productId } });
      if (!p) throw new ActionError("This product no longer exists.");
      if (!p.orderingSince) throw new ActionError("Move the product to ordering first.");
      if (testOrderId) {
        const t = await tx.testOrder.findUnique({ where: { id: testOrderId } });
        if (!t || t.productId !== productId) throw new ActionError("That test order no longer exists.");
        // The arrival date belongs to whoever placed it (Admin / Media Buyer / Supply Chain).
        const dateChange = t.placedAt && expectedOn && canPlaceTestOrder(user) ? { expectedOn: new Date(`${expectedOn}T00:00:00Z`) } : {};
        await tx.testOrder.update({ where: { id: testOrderId }, data: { name, note, quality, ...dateChange } });
      } else {
        await tx.testOrder.create({ data: { name, note, productId, createdById: user.id } });
        await notifySupply(tx, user.id, p, `${user.name} asked for test order “${name}” for ${p.name} · please place it and add the arrival date`, { supplyChain: true });
      }
      await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { test: true, name, quality } }]);
    });
    revalidate();
    return { ok: true, message: testOrderId ? "Test order updated" : "Test order requested · Admins, Media Buyer and Supply Chain notified" };
  },
});

/** "It's ordered": an Admin / Media Buyer / Supply Chain confirms the test order was placed and when it should arrive. */
export const placeTestOrderAction = defineAction({
  schema: placeTestOrderSchema,
  run: async ({ productId, testOrderId, expectedOn }, { user }) => {
    if (!canPlaceTestOrder(user)) throw new ActionError("Only Admins, Media Buyers or Supply Chain can confirm a test order was placed.");
    await db.$transaction(async (tx) => {
      const p = await tx.product.findUnique({ where: { id: productId } });
      const t = await tx.testOrder.findUnique({ where: { id: testOrderId } });
      if (!p || !t || t.productId !== productId) throw new ActionError("That test order no longer exists.");
      const placed = await tx.testOrder.updateMany({
        where: { id: testOrderId, placedAt: null },
        data: { placedAt: new Date(), placedById: user.id, expectedOn: new Date(`${expectedOn}T00:00:00Z`) },
      });
      if (placed.count !== 1) throw new ActionError("Someone already confirmed this. Refresh to see it.");
      await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { test: true, name: t.name, placed: true, expectedOn } }]);
      await notify(tx, user.id, [t.createdById, p.mediaBuyerId].map((userId) => ({
        userId,
        type: "FEEDBACK" as const,
        productId,
        message: `Test order “${t.name ?? "Test order"}” for ${p.name} is ordered · expected by ${expectedOn}`,
      })));
    });
    revalidate();
    return { ok: true, message: "Marked as ordered" };
  },
});

/** Tick (or untick) that the test units arrived. */
export const confirmTestOrderAction = defineAction({
  schema: confirmTestOrderSchema,
  run: async ({ productId, testOrderId, confirmed }, { user }) => {
    if (!canPlaceTestOrder(user) && !can(user, "orders.manage")) throw new ActionError("You can't change this test order.");
    await db.$transaction(async (tx) => {
      const t = await tx.testOrder.findUnique({ where: { id: testOrderId } });
      if (!t || t.productId !== productId) throw new ActionError("That test order no longer exists.");
      if (!t.placedAt) throw new ActionError("Confirm it was placed first.");
      const updated = await tx.testOrder.updateMany({
        where: { id: testOrderId, confirmedAt: confirmed ? null : { not: null } },
        data: confirmed ? { confirmedAt: new Date(), confirmedById: user.id } : { confirmedAt: null, confirmedById: null },
      });
      if (updated.count !== 1) throw new ActionError("Someone changed this just now. Refresh and try again.");
      await logEvents(tx, [{ type: "ORDER_UPDATED", actorId: user.id, productId, data: { test: true, name: t.name, arrived: confirmed } }]);
    });
    revalidate();
    return { ok: true, message: confirmed ? "Test units arrived" : "Marked as not arrived" };
  },
});

export const deleteTestOrderAction = defineAction({
  capability: "orders.manage",
  schema: testOrderIdSchema,
  run: async ({ productId, testOrderId }) => {
    const t = await db.testOrder.findUnique({ where: { id: testOrderId } });
    if (!t || t.productId !== productId) throw new ActionError("That test order no longer exists.");
    await db.testOrder.delete({ where: { id: testOrderId } });
    revalidate();
    return { ok: true, message: "Test order removed" };
  },
});
