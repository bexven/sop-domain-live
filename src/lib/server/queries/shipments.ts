import "server-only";
import type { BrandViewer } from "@/lib/domain/permissions";
import { canSeeBrand } from "@/lib/domain/permissions";
import { addOrderError, orderTitle } from "@/lib/domain/orders";
import { shippingStatus } from "@/lib/domain/shipments";
import { productRef } from "@/lib/format";
import { db } from "../db";
import { productScope } from "../services/brand-scope";

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/** Everything the Shipments page needs (restricted brands stay hidden like their products). */
export async function getShipmentBoard(viewer: BrandViewer) {
  const [rows, vendors, products, brands, settings] = await Promise.all([
    db.shipment.findMany({
      where: { product: productScope(viewer) },
      orderBy: [{ arrived: "asc" }, { estimatedDeliveryOn: { sort: "asc", nulls: "last" } }, { orderedOn: "desc" }],
      take: 500,
      include: {
        product: { select: { id: true, number: true, name: true, imageUrl: true, stage: true, orderingSince: true, brand: { select: { name: true, color: true } }, orders: { orderBy: { number: "desc" }, take: 1 } } },
        payments: { orderBy: [{ paidOn: "asc" }, { createdAt: "asc" }] },
        vendor: { select: { id: true, name: true } },
        productOrder: true,
        reorderOf: { select: { number: true } },
      },
    }),
    db.shippingVendor.findMany({ where: { active: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }], select: { id: true, name: true, isDefault: true } }),
    db.product.findMany({
      where: { AND: [productScope(viewer), { stage: { not: "KILLED" } }] },
      orderBy: { name: "asc" },
      take: 500,
      select: { id: true, name: true, number: true },
    }),
    db.brand.findMany({ where: { active: true }, orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true, color: true, active: true, restricted: true } }),
    db.settings.findUnique({ where: { id: 1 }, select: { shippingRatePerKgBdt: true, seaShippingRatePerKgBdt: true } }),
  ]);
  return {
    rates: { AIR: settings?.shippingRatePerKgBdt?.toString() ?? null, SEA: settings?.seaShippingRatePerKgBdt?.toString() ?? null },
    shipments: rows.map((s) => {
      const payments = s.payments.map((p) => ({ id: p.id, amountBdt: p.amountBdt.toString(), paidOn: day(p.paidOn)!, reference: p.reference, note: p.note }));
      const from = s.productOrder ?? s.product.orders[0] ?? null;
      return {
      id: s.id,
      number: s.number,
      product: { id: s.product.id, name: s.product.name, imageUrl: s.product.imageUrl, brand: s.product.brand, ref: productRef(s.product.number) },
      vendor: s.vendor,
      productOrder: s.productOrder ? { number: s.productOrder.number, name: s.productOrder.name } : null,
      /** A re-order can also be added to the product's orders, starting from this order's prices. */
      orderDraft:
        from && !addOrderError(s.product)
          ? { title: orderTitle(from), buyingPriceBdt: from.buyingPriceBdt.toString(), sellingPriceBdt: from.sellingPriceBdt.toString(), shippingMethod: from.shippingMethod, weightKg: from.weightKg?.toString() ?? null }
          : null,
      reorderOf: s.reorderOf?.number ?? null,
      orderedBy: s.orderedBy,
      orderedOn: day(s.orderedOn)!,
      totalWeightKg: s.totalWeightKg?.toString() ?? null,
      quantity: s.quantity,
      shippingCostBdt: s.shippingCostBdt?.toString() ?? null,
      estimatedDeliveryOn: day(s.estimatedDeliveryOn),
      shipping: shippingStatus(s.shippingCostBdt?.toString() ?? null, payments, s.shippingPaid),
      payments,
      arrived: s.arrived,
      arrivedOn: day(s.arrivedOn),
      arrivedAt: s.arrivedAt?.toISOString() ?? null,
      note: s.note,
      };
    }),
    vendors,
    products: products.map((p) => ({ id: p.id, name: p.name, ref: productRef(p.number) })),
    brands: brands.filter((b) => canSeeBrand(viewer, b)),
  };
}

export type ShipmentBoard = Awaited<ReturnType<typeof getShipmentBoard>>;
export type ShipmentDTO = ShipmentBoard["shipments"][number];
