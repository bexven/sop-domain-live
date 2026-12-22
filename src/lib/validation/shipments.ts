import { z } from "zod";
import { ShippingMethod } from "@/generated/prisma/enums";
import { decimalString, idSchema } from "./common";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optionalDay = z.union([day, z.literal("")]).optional().nullable().transform((v) => v || null);
const optionalId = z.string().trim().max(64).optional().nullable().transform((v) => v || null);
const optionalDecimal = (label: string, decimals: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/^\./, "0.") : null))
    .refine((v) => v === null || new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(v), `${label} must be a number`)
    .refine((v) => v === null || Number(v) <= max, `${label} is too large`);

export const shipmentSchema = z.object({
  shipmentId: optionalId,
  productId: idSchema,
  vendorId: optionalId,
  reorderOfId: optionalId,
  orderedBy: z.string().trim().min(2, "Who ordered it?").max(80),
  orderedOn: day,
  totalWeightKg: optionalDecimal("Total weight", 3, 1_000_000),
  quantity: z.coerce.number({ error: "Enter the quantity" }).int("Whole units only").min(1, "At least 1").max(10_000_000, "That's too many"),
  shippingCostBdt: optionalDecimal("Shipping cost", 2, 100_000_000),
  estimatedDeliveryOn: optionalDay,
  /** Only read for a new shipment: shipping paid straight away (empty = nothing yet). */
  paidAmount: optionalDecimal("Paid now", 2, 100_000_000),
  paidOn: optionalDay,
  arrived: z.boolean().default(false),
  arrivedOn: optionalDay,
  note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  /** A re-order that's also added to the product's orders, so it counts in its totals and profit. */
  order: z
    .object({
      name: z.string().trim().min(2, "Name the order").max(80, "Keep the name under 80 characters"),
      buyingPriceBdt: decimalString({ label: "Buying price", max: 10_000_000, allowZero: true, maxDecimals: 2 }),
      sellingPriceBdt: decimalString({ label: "Selling price", max: 10_000_000, maxDecimals: 2 }),
      shippingMethod: z.enum(ShippingMethod, { error: "Choose Air or Sea" }),
    })
    .optional()
    .nullable()
    .transform((v) => v ?? null),
});

export const shipmentArrivedSchema = z.object({ productId: idSchema, shipmentId: idSchema, arrived: z.boolean() });

/** One payment towards the shipping cost. */
export const shipmentPaymentSchema = z.object({
  productId: idSchema,
  shipmentId: idSchema,
  paymentId: optionalId,
  amount: optionalDecimal("Amount paid", 2, 100_000_000).refine((v) => Number(v) > 0, "How much was paid?").transform((v) => v!),
  paidOn: day,
  reference: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});
export const shipmentPaymentIdSchema = z.object({ productId: idSchema, shipmentId: idSchema, paymentId: idSchema });

export const shipmentIdSchema = z.object({ productId: idSchema, shipmentId: idSchema });

export const vendorSchema = z.object({ name: z.string().trim().min(2, "Vendor name").max(80) });

/** Shipments → "Add a product": lists an existing product (running) to link the shipment to. */
export const listingSchema = z.object({
  brandId: z.string().trim().min(1, "Choose the brand").max(64),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
});
