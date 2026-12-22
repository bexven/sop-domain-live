"use server";

import { revalidatePath } from "next/cache";
import { billEditError, fundBill, paymentError, paymentFacts, type Facts } from "@/lib/domain/ad-budget";
import { formatBdt } from "@/lib/format";
import { accountSchema, billPaymentSchema, fundSchema, providerSchema, recordIdSchema, spendSchema } from "@/lib/validation/ad-budget";
import { ActionError, defineAction } from "../action";
import { db } from "../db";
import { factsOf, lockFund, logAd, syncFund } from "../services/ad-funds";

function revalidate() {
  revalidatePath("/ad-budget");
}
const dayDate = (d: string) => new Date(`${d}T00:00:00Z`);
const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

function checkPaidOn(day: string) {
  if (day > todayDhaka()) throw new ActionError("The payment date is in the future. Record a payment once it's made.");
}

/** Add a provider, or rename one. */
export const saveProviderAction = defineAction({
  capability: "adbudget.manage",
  schema: providerSchema,
  run: async ({ providerId, name }, { user }) => {
    const existing = await db.adProvider.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(providerId ? { NOT: { id: providerId } } : {}) } });
    if (providerId) {
      if (existing) return { ok: false, error: "There's already a provider with that name." };
      await db.$transaction(async (tx) => {
        const p = await tx.adProvider.findUnique({ where: { id: providerId } });
        if (!p) throw new ActionError("That provider no longer exists.");
        await tx.adProvider.update({ where: { id: providerId }, data: { name } });
        await logAd(tx, user.id, "EDITED", `Provider ${p.name}`, { Name: p.name }, { Name: name });
      });
      revalidate();
      return { ok: true, message: "Provider saved", data: { id: providerId, name } };
    }
    const p =
      existing ??
      (await db.$transaction(async (tx) => {
        const created = await tx.adProvider.create({ data: { name } });
        await logAd(tx, user.id, "ADDED", `Provider ${name}`, {}, { Name: name });
        return created;
      }));
    revalidate();
    return { ok: true, message: existing ? `${p.name} is already there` : `${p.name} added`, data: { id: p.id, name: p.name } };
  },
});

/** Only a provider nothing points to can go; otherwise its records would lose their provider. */
export const deleteProviderAction = defineAction({
  capability: "adbudget.manage",
  schema: recordIdSchema,
  run: async ({ id }, { user }) => {
    const name = await db.$transaction(async (tx) => {
      const p = await tx.adProvider.findUnique({ where: { id }, include: { _count: { select: { payments: true, accounts: true } } } });
      if (!p) throw new ActionError("That provider no longer exists.");
      if (p._count.payments) throw new ActionError(`${p.name} has ${p._count.payments} ad fund${p._count.payments === 1 ? "" : "s"}. Delete or move those first.`);
      if (p._count.accounts) throw new ActionError(`${p.name} is set on ${p._count.accounts} ad account${p._count.accounts === 1 ? "" : "s"}. Change those first.`);
      await tx.adProvider.delete({ where: { id } });
      await logAd(tx, user.id, "DELETED", `Provider ${p.name}`, { Name: p.name }, {});
      return p.name;
    });
    revalidate();
    return { ok: true, message: `${name} deleted` };
  },
});

const accountFacts = (a: { name: string; currency: string; active: boolean; provider: { name: string } | null }): Facts => ({
  Name: a.name,
  Currency: a.currency,
  Provider: a.provider?.name ?? null,
  Active: a.active ? "Yes" : "No",
});
const withProvider = { provider: { select: { name: true } } } as const;

export const saveAccountAction = defineAction({
  capability: "adbudget.manage",
  schema: accountSchema,
  run: async ({ accountId, name, currency, providerId, active }, { user }) => {
    const clash = await db.adAccount.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(accountId ? { NOT: { id: accountId } } : {}) } });
    if (clash) return { ok: false, error: "There's already an ad account with that name.", fieldErrors: { name: ["Name already used"] } };
    await db.$transaction(async (tx) => {
      const data = { name, currency, providerId, active };
      if (!accountId) {
        const created = await tx.adAccount.create({ data, include: withProvider });
        await logAd(tx, user.id, "ADDED", `Ad account ${name}`, {}, accountFacts(created));
        return;
      }
      const acc = await tx.adAccount.findUnique({ where: { id: accountId }, include: { ...withProvider, _count: { select: { credits: true, spends: true } } } });
      if (!acc) throw new ActionError("That ad account no longer exists.");
      if (acc.currency !== currency && acc._count.credits + acc._count.spends > 0) {
        throw new ActionError("This account already has records, so its currency can't change. Add a new account instead.");
      }
      const saved = await tx.adAccount.update({ where: { id: accountId }, data, include: withProvider });
      await logAd(tx, user.id, "EDITED", `Ad account ${acc.name}`, accountFacts(acc), accountFacts(saved));
    });
    revalidate();
    return { ok: true, message: accountId ? "Ad account saved" : `${name} added` };
  },
});

/** An account with funds keeps its history: make it inactive instead of deleting it. */
export const deleteAccountAction = defineAction({
  capability: "adbudget.manage",
  schema: recordIdSchema,
  run: async ({ id }, { user }) => {
    const name = await db.$transaction(async (tx) => {
      const acc = await tx.adAccount.findUnique({ where: { id }, include: { ...withProvider, _count: { select: { credits: true, spends: true } } } });
      if (!acc) throw new ActionError("That ad account no longer exists.");
      if (acc._count.credits + acc._count.spends > 0) throw new ActionError(`${acc.name} has ad funds recorded, so it can't be deleted. Untick “Active” to stop using it.`);
      await tx.adAccount.delete({ where: { id } });
      await logAd(tx, user.id, "DELETED", `Ad account ${acc.name}`, accountFacts(acc), {});
      return acc.name;
    });
    revalidate();
    return { ok: true, message: `${name} deleted` };
  },
});

/** Record Ad Fund: credits per account and the provider's bill (worked out here); a new one can be paid straight away. */
export const saveFundAction = defineAction({
  capability: "adbudget.manage",
  schema: fundSchema,
  run: async ({ fundId, providerId, receivedOn, credits, feeBdt, usdRate, paid, paidAmount, paidOn, reference, note }, { user }) => {
    const number = await db.$transaction(async (tx) => {
      const before = fundId ? await lockFund(tx, fundId) : null;
      if (fundId && !before) throw new ActionError("That ad fund no longer exists.");
      if (!(await tx.adProvider.findUnique({ where: { id: providerId } }))) throw new ActionError("Pick the provider.");
      const accounts = await tx.adAccount.findMany({ where: { id: { in: credits.map((c) => c.accountId) } } });
      const byId = new Map(accounts.map((a) => [a.id, a]));
      const rows = credits.map((c) => {
        const acc = byId.get(c.accountId);
        if (!acc) throw new ActionError("Pick an ad account for every credit.");
        return { accountId: acc.id, amount: c.amount, currency: acc.currency };
      });
      if (rows.some((r) => r.currency !== "BDT") && !usdRate) {
        throw new ActionError("Enter the dollar rate (BDT per 1 USD) for the USD accounts.");
      }
      const bill = fundBill({ credits: rows, feeBdt, usdRate });
      const creditRows = rows.map((r) => ({ accountId: r.accountId, amount: r.amount, rateToBdt: r.currency === "BDT" ? "1" : (usdRate ?? "0") }));
      const data = { providerId, paidOn: dayDate(receivedOn), amountBdt: bill, feeBdt, usdRate, reference, note };

      if (before) {
        const err = billEditError(bill, before.payments);
        if (err) throw new ActionError(err);
        await tx.adCredit.deleteMany({ where: { paymentId: before.id } });
        await tx.adPayment.update({ where: { id: before.id }, data: { ...data, credits: { create: creditRows } } });
        const after = await syncFund(tx, before.id);
        await logAd(tx, user.id, "EDITED", `Ad fund #${after.number}`, factsOf(before), factsOf(after));
        return after.number;
      }

      const created = await tx.adPayment.create({ data: { ...data, createdById: user.id, credits: { create: creditRows } } });
      if (paid !== "no" && paidOn) {
        checkPaidOn(paidOn);
        const amount = paid === "part" && paidAmount ? paidAmount : bill;
        const err = paymentError(bill, [], amount);
        if (err) throw new ActionError(err);
        await tx.adBillPayment.create({ data: { fundId: created.id, amountBdt: amount, paidOn: dayDate(paidOn), createdById: user.id } });
      }
      const after = await syncFund(tx, created.id);
      await logAd(tx, user.id, "ADDED", `Ad fund #${after.number}`, {}, factsOf(after));
      for (const p of after.payments) await logAd(tx, user.id, "ADDED", `Payment on ad fund #${after.number}`, {}, paymentFacts(p));
      return after.number;
    });
    revalidate();
    return { ok: true, message: fundId ? `Ad fund #${number} saved` : `Ad fund #${number} recorded` };
  },
});

/** Pay a bill, all of it or a part, or correct a payment. */
export const saveBillPaymentAction = defineAction({
  capability: "adbudget.manage",
  schema: billPaymentSchema,
  run: async ({ fundId, paymentId, amount, paidOn, reference, note }, { user }) => {
    checkPaidOn(paidOn);
    const after = await db.$transaction(async (tx) => {
      const fund = await lockFund(tx, fundId);
      if (!fund) throw new ActionError("That ad fund no longer exists.");
      const existing = paymentId ? fund.payments.find((p) => p.id === paymentId) : null;
      if (paymentId && !existing) throw new ActionError("That payment no longer exists.");
      const err = paymentError(fund.billBdt, fund.payments.filter((p) => p.id !== paymentId), amount);
      if (err) throw new ActionError(err);
      const data = { amountBdt: amount, paidOn: dayDate(paidOn), reference, note };
      if (existing) await tx.adBillPayment.update({ where: { id: existing.id }, data });
      else await tx.adBillPayment.create({ data: { ...data, fundId, createdById: user.id } });
      await logAd(tx, user.id, existing ? "EDITED" : "ADDED", `Payment on ad fund #${fund.number}`, existing ? paymentFacts(existing) : {}, paymentFacts({ amountBdt: amount, paidOn, reference, note }));
      return syncFund(tx, fundId);
    });
    revalidate();
    return { ok: true, message: after.state === "paid" ? `Ad fund #${after.number} is fully paid` : `Payment saved · ${formatBdt(after.dueBdt)} left on ad fund #${after.number}` };
  },
});

export const deleteBillPaymentAction = defineAction({
  capability: "adbudget.manage",
  schema: recordIdSchema,
  run: async ({ id }, { user }) => {
    const after = await db.$transaction(async (tx) => {
      const row = await tx.adBillPayment.findUnique({ where: { id }, select: { fundId: true } });
      const fund = row ? await lockFund(tx, row.fundId) : null;
      const p = fund?.payments.find((x) => x.id === id);
      if (!fund || !p) throw new ActionError("That payment no longer exists.");
      await tx.adBillPayment.delete({ where: { id } });
      await logAd(tx, user.id, "DELETED", `Payment on ad fund #${fund.number}`, paymentFacts(p), {});
      return syncFund(tx, fund.id);
    });
    revalidate();
    return { ok: true, message: `Payment deleted · ${formatBdt(after.dueBdt)} left on ad fund #${after.number}` };
  },
});

/** Deletes the fund and its payments; the change log keeps what they were. */
export const deleteFundAction = defineAction({
  capability: "adbudget.manage",
  schema: recordIdSchema,
  run: async ({ id }, { user }) => {
    const number = await db.$transaction(async (tx) => {
      const f = await lockFund(tx, id);
      if (!f) throw new ActionError("That ad fund no longer exists.");
      for (const p of f.payments) await logAd(tx, user.id, "DELETED", `Payment on ad fund #${f.number}`, paymentFacts(p), {});
      await logAd(tx, user.id, "DELETED", `Ad fund #${f.number}`, factsOf(f), {});
      await tx.adPayment.delete({ where: { id } });
      return f.number;
    });
    revalidate();
    return { ok: true, message: `Ad fund #${number} deleted` };
  },
});

export const saveSpendAction = defineAction({
  capability: "adbudget.manage",
  schema: spendSchema,
  run: async ({ spendId, accountId, spentOn, amount, note }, { user }) => {
    if (!(await db.adAccount.findUnique({ where: { id: accountId } }))) throw new ActionError("Pick an ad account.");
    const data = { accountId, spentOn: dayDate(spentOn), amount, note };
    if (spendId) {
      if (!(await db.adSpend.findUnique({ where: { id: spendId } }))) throw new ActionError("That entry no longer exists.");
      await db.adSpend.update({ where: { id: spendId }, data });
    } else {
      await db.adSpend.create({ data: { ...data, createdById: user.id } });
    }
    revalidate();
    return { ok: true, message: spendId ? "Spend updated" : "Spend added" };
  },
});

export const deleteSpendAction = defineAction({
  capability: "adbudget.manage",
  schema: recordIdSchema,
  run: async ({ id }) => {
    if (!(await db.adSpend.findUnique({ where: { id } }))) throw new ActionError("That entry no longer exists.");
    await db.adSpend.delete({ where: { id } });
    revalidate();
    return { ok: true, message: "Spend entry deleted" };
  },
});
