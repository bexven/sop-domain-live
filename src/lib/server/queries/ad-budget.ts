import "server-only";
import Decimal from "decimal.js";
import { costBreakdown, fundHistory, monthOf, providerBalance, sumBy, type Change } from "@/lib/domain/ad-budget";
import { db } from "../db";
import { FUND_INCLUDE, toFund } from "../services/ad-funds";

/** Everything the Ad budget page needs; the sums use the pure rules in domain/ad-budget. */
export async function getAdBudget(month: string) {
  const [providers, accounts, rows, log] = await Promise.all([
    db.adProvider.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { payments: true, accounts: true } } } }),
    db.adAccount.findMany({ orderBy: [{ currency: "asc" }, { name: "asc" }], include: { provider: { select: { name: true } }, _count: { select: { credits: true, spends: true } } } }),
    db.adPayment.findMany({ orderBy: [{ paidOn: "desc" }, { number: "desc" }], include: FUND_INCLUDE }),
    db.adBudgetLog.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 300, include: { actor: { select: { name: true, avatarColor: true, avatarAssetId: true } } } }),
  ]);

  const funds = rows.map(toFund);
  const inMonth = funds.filter((f) => monthOf(f.receivedOn) === month);
  const monthCredits = inMonth.flatMap((f) => f.credits);
  const allCredits = funds.flatMap((f) => f.credits);
  const balance = providerBalance(funds);
  const months = [...new Set(funds.map((f) => monthOf(f.receivedOn)))].sort().reverse();

  return {
    month,
    providers: providers.map((p) => ({ id: p.id, name: p.name, inUse: p._count.payments + p._count.accounts > 0 })),
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      currency: a.currency,
      providerId: a.providerId,
      providerName: a.provider?.name ?? null,
      active: a.active,
      inUse: a._count.credits + a._count.spends > 0,
      credited: sumBy(allCredits.filter((c) => c.accountId === a.id), () => "x", (c) => c.amount).x ?? "0.00",
      monthCredited: sumBy(monthCredits.filter((c) => c.accountId === a.id), () => "x", (c) => c.amount).x ?? "0.00",
      monthBillBdt: sumBy(monthCredits.filter((c) => c.accountId === a.id), () => "x", (c) => c.billBdt).x ?? "0.00",
    })),
    funds,
    history: fundHistory(funds),
    /** Who added, edited or deleted what (newest 300). */
    log: log.map((l) => ({ id: l.id, action: l.action, item: l.item, changes: l.changes as Change[], at: l.createdAt.toISOString(), actor: l.actor })),
    overview: {
      monthCost: costBreakdown(inMonth),
      monthCostBdt: sumBy(inMonth, () => "x", (f) => f.billBdt).x ?? "0.00",
      monthReceivedByCurrency: sumBy(monthCredits, (c) => c.currency, (c) => c.amount),
      monthFeeBdt: sumBy(inMonth, () => "x", (f) => f.feeBdt).x ?? "0.00",
      ...balance,
    },
    providerBalances: providers.map((p) => ({ id: p.id, name: p.name, ...providerBalance(funds.filter((f) => f.providerId === p.id)) })),
    /** Ad spend = what the ad funds cost, month by month (automatic). */
    monthly: months.map((m) => {
      const fs = funds.filter((f) => monthOf(f.receivedOn) === m);
      const cs = fs.flatMap((f) => f.credits);
      return {
        month: m,
        totalBdt: sumBy(fs, () => "x", (f) => f.billBdt).x ?? "0.00",
        cost: costBreakdown(fs),
        paidBdt: sumBy(fs, () => "x", (f) => f.paidBdt).x ?? "0.00",
        unpaidBdt: sumBy(fs, () => "x", (f) => f.dueBdt).x ?? "0.00",
        feeBdt: sumBy(fs, () => "x", (f) => f.feeBdt).x ?? "0.00",
        receivedByCurrency: sumBy(cs, (c) => c.currency, (c) => c.amount),
        byAccount: Object.entries(sumBy(cs, (c) => c.accountId, (c) => c.billBdt))
          .map(([accountId, bdt]) => ({ accountId, name: cs.find((c) => c.accountId === accountId)!.accountName, billBdt: bdt }))
          .sort((a, b) => new Decimal(b.billBdt).cmp(a.billBdt)),
      };
    }),
  };
}

export type AdBudget = Awaited<ReturnType<typeof getAdBudget>>;
