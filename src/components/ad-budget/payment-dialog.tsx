"use client";

import { useState, useTransition } from "react";
import { SaveIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Field, fieldA11y } from "@/components/common/field";
import { useNavRouter } from "@/components/shell/nav-progress";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { billStatus, halfOf } from "@/lib/domain/ad-budget";
import { formatBdt } from "@/lib/format";
import { deleteBillPaymentAction, saveBillPaymentAction } from "@/lib/server/actions/ad-budget";
import type { AdBudget } from "@/lib/server/queries/ad-budget";

export type Fund = AdBudget["funds"][number];
export type Payment = Fund["payments"][number];

export const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());

/** Deletes a payment after one confirm; true when it's gone. */
export async function removePayment(f: Fund, p: Payment): Promise<boolean> {
  if (!window.confirm(`Delete the ${formatBdt(p.amountBdt)} payment on ad fund #${f.number}? The bill goes back to having that much left to pay.`)) return false;
  const r = await deleteBillPaymentAction({ id: p.id });
  if (r.ok) toast.success(r.message);
  else toast.error(r.error);
  return r.ok;
}

/** Pay a provider's bill, all of it or a part, or correct a payment. */
export function PaymentDialog({ fund, payment, onClose }: { fund: Fund; payment: Payment | null; onClose: () => void }) {
  const router = useNavRouter();
  const left = billStatus(fund.billBdt, fund.payments.filter((p) => p.id !== payment?.id)).dueBdt;
  const [amount, setAmount] = useState(String(Number(payment?.amountBdt ?? left)));
  const [paidOn, setPaidOn] = useState(payment?.paidOn ?? todayDhaka());
  const [reference, setReference] = useState(payment?.reference ?? "");
  const [note, setNote] = useState(payment?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();
  const after = Math.round((Number(left) - Number(amount || 0)) * 100) / 100;
  const half = halfOf(fund.billBdt);
  const quick = [
    ...(Number(half) < Number(left) ? [["50% of the bill", half] as const] : []),
    [fund.payments.some((p) => p.id !== payment?.id) ? "Everything left" : "Full bill", String(Number(left))] as const,
  ];

  function save() {
    startTransition(async () => {
      const r = await saveBillPaymentAction({ fundId: fund.id, paymentId: payment?.id ?? null, amount, paidOn, reference, note });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success(r.message);
      onClose();
      router.refresh();
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{payment ? `Edit payment on ad fund #${fund.number}` : `Pay ad fund #${fund.number}`}</DialogTitle>
          <DialogDescription>
            {fund.provider} · bill {formatBdt(fund.billBdt)}. Pay it all, or a part now and the rest later.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="bp-amount" label="Amount paid (৳) *" error={errors.amount?.[0]}>
              <Input
                {...fieldA11y("bp-amount", errors.amount?.[0])}
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                inputMode="decimal"
                className="num"
                autoFocus
              />
            </Field>
            <Field id="bp-date" label="Paid on *" error={errors.paidOn?.[0]}>
              <Input {...fieldA11y("bp-date", errors.paidOn?.[0])} type="date" max={todayDhaka()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className="num" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quick.map(([label, value]) => (
              <Button key={label} type="button" size="sm" variant="outline" onClick={() => setAmount(value)}>
                {label} <span className="num">{formatBdt(value)}</span>
              </Button>
            ))}
          </div>
          <p className="flex items-baseline justify-between gap-2 rounded-panel bg-slate-50 px-3 py-2.5 text-body text-slate-700 ring-1 ring-slate-200 ring-inset" aria-live="polite">
            {after < 0 ? (
              <span className="text-rose-700">That&apos;s {formatBdt(-after)} more than what&apos;s left on this bill.</span>
            ) : (
              <>
                Left to pay after this <span className="num text-section text-slate-900">{formatBdt(after)}</span>
              </>
            )}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="bp-ref" label="Reference">
              <Input id="bp-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction ID, bKash ref…" />
            </Field>
            <Field id="bp-note" label="Note">
              <Input id="bp-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          {payment ? (
            <Button
              variant="ghost"
              className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  if (!(await removePayment(fund, payment))) return;
                  onClose();
                  router.refresh();
                })
              }
            >
              <Trash2Icon /> Delete
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={save} disabled={pending || !(Number(amount) > 0) || after < 0 || !paidOn}>
              <SaveIcon /> {payment ? "Save" : "Save payment"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
