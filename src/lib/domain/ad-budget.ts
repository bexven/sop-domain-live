import Decimal from "decimal.js";
import { formatBdt, formatDate, formatUsd } from "@/lib/format";

/**
 * Ad Budget (pure). The provider loads our ad accounts ("ad fund") and bills us in BDT (owner's rule):
 *   bill = BDT credited + the provider's fee (a BDT amount) + USD credited × that fund's dollar rate.
 * Other currencies, if added, are valued with their own rate the same way as USD.
 * We owe the provider whatever is still unpaid.
 */

/** Currencies offered for ad accounts. Add a code here to support another one. */
export const CURRENCIES = ["BDT", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number] | (string & {});

type Credit = { amount: string; currency: string };
type FundInput = { credits: Credit[]; feeBdt: string | null; usdRate: string | null };

/** BDT value of one credit: BDT as is; other currencies × the fund's rate (0 until a rate is entered). */
export function creditBdt(c: Credit, usdRate: string | null): Decimal {
  if (c.currency === "BDT") return new Decimal(c.amount);
  return new Decimal(c.amount).times(usdRate && Number(usdRate) > 0 ? usdRate : 0);
}

/** The provider's bill for one ad fund, in BDT. */
export function fundBill(f: FundInput): string {
  const credits = f.credits.reduce((sum, c) => sum.plus(creditBdt(c, f.usdRate)), new Decimal(0));
  return credits.plus(f.feeBdt || 0).toDecimalPlaces(2).toFixed(2);
}

type Fund = { billBdt: string; paidBdt: string };

/** A bill is unpaid, part paid (e.g. 50% now, 50% later) or paid. */
export type BillState = "unpaid" | "part" | "paid";

export function billStatus(billBdt: string, payments: { amountBdt: string }[]): { state: BillState; paidBdt: string; dueBdt: string } {
  const paid = payments.reduce((s, p) => s.plus(p.amountBdt), new Decimal(0));
  const due = Decimal.max(0, new Decimal(billBdt).minus(paid));
  return { state: due.lte(0) ? "paid" : paid.gt(0) ? "part" : "unpaid", paidBdt: paid.toFixed(2), dueBdt: due.toFixed(2) };
}

/** A payment can't be more than what's left on the bill (`otherPayments` = every payment except the one being saved). */
export function paymentError(billBdt: string, otherPayments: { amountBdt: string }[], amountBdt: string): string | null {
  const { dueBdt } = billStatus(billBdt, otherPayments);
  if (new Decimal(amountBdt).lte(dueBdt)) return null;
  return Number(dueBdt) === 0 ? "This bill is already fully paid." : `Only ${formatBdt(dueBdt)} is left to pay on this bill.`;
}

/** A bill can't be corrected to less than what's already paid on it. */
export function billEditError(newBillBdt: string, payments: { amountBdt: string }[]): string | null {
  const { paidBdt } = billStatus(newBillBdt, payments);
  if (new Decimal(paidBdt).lte(newBillBdt)) return null;
  return `${formatBdt(paidBdt)} is already paid on this bill, but the new total is ${formatBdt(newBillBdt)}. Correct the payment first.`;
}

/** Half of a BDT amount, to the paisa. */
export function halfOf(amountBdt: string): string {
  return new Decimal(amountBdt).div(2).toDecimalPlaces(2).toString();
}

/** What we still owe the provider (what's left on every bill) and what's already paid. */
export function providerBalance(funds: Fund[]) {
  let owed = new Decimal(0);
  let paid = new Decimal(0);
  let unpaidCount = 0;
  for (const f of funds) {
    const { dueBdt } = billStatus(f.billBdt, [{ amountBdt: f.paidBdt }]);
    paid = paid.plus(f.paidBdt);
    owed = owed.plus(dueBdt);
    if (Number(dueBdt) > 0) unpaidCount++;
  }
  return { owedBdt: owed.toFixed(2), paidBdt: paid.toFixed(2), unpaidCount, settled: owed.lte(0) };
}

/** An amount in its own currency, e.g. ৳10,000 or $500.00. */
export function money(amount: string | number, currency: string): string {
  if (currency === "BDT") return formatBdt(amount);
  if (currency === "USD") return formatUsd(amount);
  return `${currency} ${Number(amount).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Readable facts about a record, by label; `null` = nothing there. */
export type Facts = Record<string, string | null>;
export type Change = { label: string; from: string | null; to: string | null };

/** What changed between two versions of a record. Adding = from {}, deleting = to {} (so a deleted record stays readable). */
export function diffFacts(before: Facts, after: Facts): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .map((label) => ({ label, from: before[label] ?? null, to: after[label] ?? null }))
    .filter((c) => c.from !== c.to);
}

const dayText = (day: string) => formatDate(new Date(`${day}T00:00:00Z`));

export function fundFacts(f: {
  provider: string;
  receivedOn: string;
  credits: { accountName: string; currency: string; amount: string }[];
  feeBdt: string;
  usdRate: string | null;
  billBdt: string;
  reference: string | null;
  note: string | null;
}): Facts {
  return {
    Provider: f.provider,
    "Received on": dayText(f.receivedOn),
    Accounts: f.credits.map((c) => `${c.accountName} ${money(c.amount, c.currency)}`).sort().join(", "),
    Fee: Number(f.feeBdt) ? formatBdt(f.feeBdt) : null,
    "USD rate": f.usdRate ? `৳${Number(f.usdRate)}` : null,
    Bill: formatBdt(f.billBdt),
    Reference: f.reference,
    Note: f.note,
  };
}

export function paymentFacts(p: { amountBdt: string; paidOn: string; reference: string | null; note: string | null }): Facts {
  return { Amount: formatBdt(p.amountBdt), "Paid on": dayText(p.paidOn), Reference: p.reference, Note: p.note };
}

/** "YYYY-MM" for a "YYYY-MM-DD" day. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The month before / after "YYYY-MM". */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Sums amounts by key (e.g. account id, currency or month). */
export function sumBy<T>(rows: T[], key: (r: T) => string, amount: (r: T) => string): Record<string, string> {
  const out: Record<string, Decimal> = {};
  for (const r of rows) {
    const k = key(r);
    out[k] = (out[k] ?? new Decimal(0)).plus(amount(r));
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.toFixed(2)]));
}

type CostCredit = { currency: string; amount: string; billBdt: string };

/** What a set of funds cost in BDT, split into BDT loaded, other currencies (at their rates) and fees. */
export function costBreakdown(funds: { feeBdt: string; credits: CostCredit[] }[]) {
  let bdt = new Decimal(0);
  let foreignBdt = new Decimal(0);
  let fee = new Decimal(0);
  const foreign: Record<string, Decimal> = {};
  const foreignValue: Record<string, Decimal> = {};
  for (const f of funds) {
    fee = fee.plus(f.feeBdt || 0);
    for (const c of f.credits) {
      if (c.currency === "BDT") bdt = bdt.plus(c.amount);
      else {
        foreignBdt = foreignBdt.plus(c.billBdt);
        foreign[c.currency] = (foreign[c.currency] ?? new Decimal(0)).plus(c.amount);
        foreignValue[c.currency] = (foreignValue[c.currency] ?? new Decimal(0)).plus(c.billBdt);
      }
    }
  }
  return {
    bdtBdt: bdt.toFixed(2),
    foreignBdt: foreignBdt.toFixed(2),
    foreignByCurrency: Object.fromEntries(Object.entries(foreign).map(([k, v]) => [k, v.toFixed(2)])),
    foreignBdtByCurrency: Object.fromEntries(Object.entries(foreignValue).map(([k, v]) => [k, v.toFixed(2)])),
    feeBdt: fee.toFixed(2),
    totalBdt: bdt.plus(foreignBdt).plus(fee).toFixed(2),
  };
}

export type HistoryEntry =
  | { kind: "credit"; key: string; date: string; fundNumber: number; provider: string; accountName: string; currency: string; amount: string; bdt: string; rate: string | null }
  | { kind: "fee"; key: string; date: string; fundNumber: number; provider: string; bdt: string }
  | { kind: "paid"; key: string; date: string; fundNumber: number; provider: string; accountNames: string[]; bdt: string; reference: string | null; part: boolean };

type HistoryFund = {
  id: string;
  number: number;
  provider: string;
  receivedOn: string;
  feeBdt: string;
  billBdt: string;
  reference: string | null;
  payments: { id: string; amountBdt: string; paidOn: string; reference: string | null }[];
  credits: (CostCredit & { id: string; accountName: string; rate: string | null })[];
};

/**
 * Every money movement, newest first: each account credit on the fund's receive day, the provider's fee,
 * and each payment to the provider on its paid day.
 */
export function fundHistory(funds: HistoryFund[]): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const f of funds) {
    for (const c of f.credits) {
      out.push({ kind: "credit", key: `c-${c.id}`, date: f.receivedOn, fundNumber: f.number, provider: f.provider, accountName: c.accountName, currency: c.currency, amount: c.amount, bdt: c.billBdt, rate: c.currency === "BDT" ? null : c.rate });
    }
    if (Number(f.feeBdt)) out.push({ kind: "fee", key: `f-${f.id}`, date: f.receivedOn, fundNumber: f.number, provider: f.provider, bdt: new Decimal(f.feeBdt).toFixed(2) });
    for (const p of f.payments) {
      out.push({
        kind: "paid",
        key: `p-${p.id}`,
        date: p.paidOn,
        fundNumber: f.number,
        provider: f.provider,
        accountNames: [...new Set(f.credits.map((c) => c.accountName))],
        bdt: p.amountBdt,
        reference: p.reference ?? f.reference,
        part: new Decimal(p.amountBdt).lt(f.billBdt),
      });
    }
  }
  const order = { paid: 0, fee: 1, credit: 2 } as const;
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.fundNumber - a.fundNumber || order[a.kind] - order[b.kind]);
}
