import Decimal from "decimal.js";
import { formatBdt } from "@/lib/format";

/**
 * Paying in installments (pure): any amount, any number of times, until nothing is due.
 * Used for the ad fund provider's bills and for shipping costs.
 */

export type BillState = "unpaid" | "part" | "paid";
type Paid = { amountBdt: string };

export function billStatus(totalBdt: string, payments: Paid[]): { state: BillState; paidBdt: string; dueBdt: string } {
  const paid = payments.reduce((s, p) => s.plus(p.amountBdt), new Decimal(0));
  const due = Decimal.max(0, new Decimal(totalBdt).minus(paid));
  return { state: due.lte(0) ? "paid" : paid.gt(0) ? "part" : "unpaid", paidBdt: paid.toFixed(2), dueBdt: due.toFixed(2) };
}

/** A payment can't be more than what's due (`otherPayments` = every payment except the one being saved). */
export function paymentError(totalBdt: string, otherPayments: Paid[], amountBdt: string): string | null {
  const { dueBdt } = billStatus(totalBdt, otherPayments);
  if (new Decimal(amountBdt).lte(dueBdt)) return null;
  return Number(dueBdt) === 0 ? "This is already fully paid." : `Only ${formatBdt(dueBdt)} is due.`;
}

/** A total can't be corrected to less than what's already paid on it. */
export function billEditError(newTotalBdt: string, payments: Paid[]): string | null {
  const { paidBdt } = billStatus(newTotalBdt, payments);
  if (new Decimal(paidBdt).lte(newTotalBdt)) return null;
  return `${formatBdt(paidBdt)} is already paid, but the new total is ${formatBdt(newTotalBdt)}. Correct the payment first.`;
}
