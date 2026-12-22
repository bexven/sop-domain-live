import "server-only";
import Decimal from "decimal.js";
import type { AdLogAction } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { creditBdt, diffFacts, fundFacts, type Facts } from "@/lib/domain/ad-budget";
import { billStatus } from "@/lib/domain/installments";
import type { Tx } from "../db";

const day = (d: Date) => d.toISOString().slice(0, 10);

export const FUND_INCLUDE = {
  provider: { select: { name: true } },
  credits: { include: { account: { select: { name: true, currency: true } } } },
  payments: { orderBy: [{ paidOn: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.AdPaymentInclude;

type FundRow = Prisma.AdPaymentGetPayload<{ include: typeof FUND_INCLUDE }>;

/** An ad fund as the page and the rules read it: its bill, the payments made on it and what's left. */
export function toFund(f: FundRow) {
  const usdRate = f.usdRate?.toString() ?? null;
  const credits = f.credits.map((c) => ({
    rate: c.account.currency === "BDT" ? null : (usdRate ?? c.rateToBdt.toString()),
    id: c.id,
    accountId: c.accountId,
    accountName: c.account.name,
    currency: c.account.currency,
    amount: c.amount.toString(),
    // Funds recorded before the bill existed have no fund-level rate: use the credit's own rate.
    billBdt: creditBdt({ amount: c.amount.toString(), currency: c.account.currency }, usdRate ?? c.rateToBdt.toString()).toFixed(2),
  }));
  // The bill is always the sum of its parts, so USD × rate is counted in every total.
  const billBdt = credits.reduce((sum, c) => sum.plus(c.billBdt), new Decimal(f.feeBdt.toString())).toFixed(2);
  const payments = f.payments.map((p) => ({ id: p.id, amountBdt: p.amountBdt.toString(), paidOn: day(p.paidOn), reference: p.reference, note: p.note }));
  return {
    id: f.id,
    number: f.number,
    providerId: f.providerId,
    provider: f.provider.name,
    receivedOn: day(f.paidOn),
    billBdt,
    feeBdt: f.feeBdt.toString(),
    usdRate,
    ...billStatus(billBdt, payments),
    payments,
    reference: f.reference,
    note: f.note,
    credits,
  };
}

export type AdFund = ReturnType<typeof toFund>;

/** Loads a fund and holds it until the transaction ends, so two people can't pay or edit the same bill at once. */
export async function lockFund(tx: Tx, id: string): Promise<AdFund | null> {
  await tx.$queryRaw`SELECT "id" FROM "AdPayment" WHERE "id" = ${id} FOR UPDATE`;
  const row = await tx.adPayment.findUnique({ where: { id }, include: FUND_INCLUDE });
  return row ? toFund(row) : null;
}

/** Keeps the fund's paid / paidAt in step with its payments and returns the fund as it is now. */
export async function syncFund(tx: Tx, id: string): Promise<AdFund> {
  const f = toFund(await tx.adPayment.findUniqueOrThrow({ where: { id }, include: FUND_INCLUDE }));
  const last = f.state === "paid" ? f.payments.at(-1)?.paidOn : null;
  await tx.adPayment.update({ where: { id }, data: { paid: f.state === "paid", paidAt: last ? new Date(`${last}T00:00:00Z`) : null } });
  return f;
}

/** The change log: who added, edited or deleted what. Saving without changing anything leaves no line. */
export async function logAd(tx: Tx, actorId: string, action: AdLogAction, item: string, before: Facts, after: Facts) {
  const changes = diffFacts(before, after);
  if (changes.length === 0) return;
  await tx.adBudgetLog.create({ data: { action, item, changes, actorId } });
}

export const factsOf = (f: AdFund) => fundFacts(f);
