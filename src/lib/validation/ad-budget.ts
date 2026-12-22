import { z } from "zod";
import { idSchema } from "./common";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const amount = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/^\./, "0."))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), `${label} must be a number`)
    .refine((v) => Number(v) > 0, `${label} must be more than 0`)
    .refine((v) => Number(v) <= 1_000_000_000, `${label} is too large`);
const optionalId = z.string().trim().max(64).optional().nullable().transform((v) => v || null);

export const providerSchema = z.object({ providerId: optionalId, name: z.string().trim().min(2, "Provider name").max(80) });

export const accountSchema = z.object({
  accountId: optionalId,
  name: z.string().trim().min(2, "Account name").max(80),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code, e.g. BDT or USD"),
  providerId: optionalId,
  active: z.boolean().default(true),
});

const money0 = (label: string) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/^\./, "0.") : "0"))
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v), `${label} must be a number`)
    .refine((v) => Number(v) <= 1_000_000_000, `${label} is too large`);

/** "Record Ad Fund": what the provider loaded into our accounts, their bill and (when new) what we paid straight away. */
export const fundSchema = z
  .object({
    fundId: optionalId,
    providerId: idSchema,
    receivedOn: day,
    credits: z.array(z.object({ accountId: idSchema, amount: amount("Amount credited") })).min(1, "Add at least one ad account credited").max(20),
    feeBdt: money0("Fee"),
    usdRate: z
      .string()
      .trim()
      .optional()
      .nullable()
      .transform((v) => v || null)
      .refine((v) => v === null || /^\d+(\.\d{1,4})?$/.test(v), "Enter the dollar rate, e.g. 128.50"),
    /** Only read when the fund is new; after that, payments are recorded on their own. */
    paid: z.enum(["no", "part", "full"]).default("no"),
    paidAmount: z.string().trim().optional().nullable().transform((v) => v || null),
    paidOn: z.union([day, z.literal("")]).optional().nullable().transform((v) => v || null),
    reference: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
    note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.fundId || v.paid === "no") return;
    if (!v.paidOn) ctx.addIssue({ code: "custom", path: ["paidOn"], message: "When was it paid?" });
    if (v.paid === "part" && !(v.paidAmount && /^\d+(\.\d{1,2})?$/.test(v.paidAmount) && Number(v.paidAmount) > 0)) {
      ctx.addIssue({ code: "custom", path: ["paidAmount"], message: "How much was paid?" });
    }
  });

/** One payment to the provider for a bill (all of it or a part). */
export const billPaymentSchema = z.object({
  fundId: idSchema,
  paymentId: optionalId,
  amount: amount("Amount paid"),
  paidOn: day,
  reference: z.string().trim().max(200).optional().nullable().transform((v) => v || null),
  note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
});

export const spendSchema = z.object({
  spendId: optionalId,
  accountId: idSchema,
  spentOn: day,
  amount: amount("Spend"),
  note: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
});

export const recordIdSchema = z.object({ id: idSchema });
