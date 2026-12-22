"use client";

import { useState, useTransition } from "react";
import { PencilIcon, SaveIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Field, fieldA11y } from "@/components/common/field";
import { useNavRouter } from "@/components/shell/nav-progress";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { billStatus } from "@/lib/domain/installments";
import { formatBdt, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Paying in installments: any amount, any number of times. Shared by ad fund bills and shipping costs. */

export type Installment = { id: string; amountBdt: string; paidOn: string; reference: string | null; note: string | null };
type Result = { ok: true; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string[]> };
export type PaymentInput = { paymentId: string | null; amount: string; paidOn: string; reference: string; note: string };

const todayDhaka = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const d = (day: string) => formatDate(new Date(`${day}T00:00:00Z`));
const DELETE = "text-rose-700 hover:bg-rose-50 hover:text-rose-800";

/** "Bill ৳20,800 · Paid ৳8,000 · Due ৳12,800". */
export function DueStrip({ totalLabel, totalBdt, paidBdt, dueBdt, className }: { totalLabel: string; totalBdt: string; paidBdt: string; dueBdt: string; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-3 gap-2", className)}>
      {(
        [
          [totalLabel, totalBdt, "text-slate-900"],
          ["We paid", paidBdt, "text-emerald-800"],
          ["Due", dueBdt, Number(dueBdt) > 0 ? "text-rose-700" : "text-slate-900"],
        ] as const
      ).map(([label, value, tone]) => (
        <div key={label} className="min-w-0">
          <dt className="text-meta font-normal text-slate-600">{label}</dt>
          <dd className={cn("num text-section", tone)}>{formatBdt(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

async function confirmDelete(p: Installment, onDelete: (id: string) => Promise<Result>): Promise<boolean> {
  if (!window.confirm(`Delete the ${formatBdt(p.amountBdt)} payment of ${d(p.paidOn)}? The due goes up by that much.`)) return false;
  const r = await onDelete(p.id);
  if (r.ok) toast.success(r.message);
  else toast.error(r.error);
  return r.ok;
}

/** Every payment so far, oldest first, each with edit and delete. */
export function PaymentList({ label, payments, canManage, onEdit, onDelete }: { label: string; payments: Installment[]; canManage: boolean; onEdit: (p: Installment) => void; onDelete: (id: string) => Promise<Result> }) {
  const router = useNavRouter();
  const [pending, startTransition] = useTransition();
  if (payments.length === 0) return null;
  return (
    <ul aria-label={`Payments on ${label}`} className="divide-y divide-slate-900/[0.06] rounded-control bg-slate-50 ring-1 ring-slate-900/[0.04] ring-inset">
      {payments.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-meta text-slate-700">
          <span className="font-normal">Paid</span>
          <span className="num font-semibold text-emerald-800">{formatBdt(p.amountBdt)}</span>
          <span className="num">{d(p.paidOn)}</span>
          {p.reference ? <span className="num font-normal text-slate-600">Ref {p.reference}</span> : null}
          {p.note ? <span className="font-normal [overflow-wrap:anywhere] text-slate-600">{p.note}</span> : null}
          {canManage ? (
            <span className="ml-auto flex items-center">
              <Button size="icon-sm" variant="ghost" disabled={pending} title="Edit payment" aria-label={`Edit the ${formatBdt(p.amountBdt)} payment on ${label}`} onClick={() => onEdit(p)}>
                <PencilIcon />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                className={DELETE}
                disabled={pending}
                title="Delete payment"
                aria-label={`Delete the ${formatBdt(p.amountBdt)} payment on ${label}`}
                onClick={() =>
                  startTransition(async () => {
                    if (await confirmDelete(p, onDelete)) router.refresh();
                  })
                }
              >
                <Trash2Icon />
              </Button>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Type what was paid; the due updates. Shows every payment so far. Opens on a new payment, or on one to correct.
 */
export function PaymentDialog({
  title,
  label,
  totalLabel,
  totalBdt,
  payments,
  payment = null,
  onSave,
  onDelete,
  onClose,
}: {
  title: string;
  /** What's being paid, e.g. "ad fund 3" (for screen readers). */
  label: string;
  totalLabel: string;
  totalBdt: string;
  payments: Installment[];
  payment?: Installment | null;
  onSave: (input: PaymentInput) => Promise<Result>;
  onDelete: (id: string) => Promise<Result>;
  onClose: () => void;
}) {
  const router = useNavRouter();
  const [editing, setEditing] = useState(payment);
  const others = payments.filter((p) => p.id !== editing?.id);
  const before = billStatus(totalBdt, others);
  const [amount, setAmount] = useState(payment ? String(Number(payment.amountBdt)) : "");
  const [paidOn, setPaidOn] = useState(payment?.paidOn ?? todayDhaka());
  const [reference, setReference] = useState(payment?.reference ?? "");
  const [note, setNote] = useState(payment?.note ?? "");
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, startTransition] = useTransition();
  const typed = /^\d*\.?\d{0,2}$/.test(amount) && Number(amount) > 0 ? amount : "0";
  const over = Number(typed) > Number(before.dueBdt);
  const now = billStatus(totalBdt, [...others, { amountBdt: typed }]);

  function edit(p: Installment) {
    setEditing(p);
    setAmount(String(Number(p.amountBdt)));
    setPaidOn(p.paidOn);
    setReference(p.reference ?? "");
    setNote(p.note ?? "");
  }

  function save() {
    startTransition(async () => {
      const r = await onSave({ paymentId: editing?.id ?? null, amount, paidOn, reference, note });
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
          <DialogTitle>{editing ? "Edit payment" : "Add payment"} · {title}</DialogTitle>
          <DialogDescription>Enter how much was paid. You can add more payments later, any amount each time.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          id="payment-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div aria-live="polite" className="grid gap-1.5 rounded-panel bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200 ring-inset">
            <DueStrip totalLabel={totalLabel} totalBdt={totalBdt} paidBdt={now.paidBdt} dueBdt={now.dueBdt} />
            {over ? <p className="text-meta text-rose-700">That&apos;s more than the {formatBdt(before.dueBdt)} due.</p> : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="pay-amount" label="Amount paid (৳) *" error={errors.amount?.[0]}>
              <Input {...fieldA11y("pay-amount", errors.amount?.[0])} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" className="num" placeholder="0" autoFocus autoComplete="off" />
            </Field>
            <Field id="pay-date" label="Paid on *" error={errors.paidOn?.[0]}>
              <Input {...fieldA11y("pay-date", errors.paidOn?.[0])} type="date" max={todayDhaka()} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} className="num" />
            </Field>
            <Field id="pay-ref" label="Reference">
              <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transaction ID, bKash ref…" />
            </Field>
            <Field id="pay-note" label="Note">
              <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        </form>
        {others.length ? (
          <section aria-labelledby="pay-list-h" className="grid gap-1.5">
            <h3 id="pay-list-h" className="text-meta text-slate-700">
              {editing ? "Other payments" : "Paid so far"}
            </h3>
            <PaymentList
              label={label}
              payments={others}
              canManage
              onEdit={edit}
              onDelete={async (id) => {
                const r = await onDelete(id);
                if (r.ok) onClose();
                return r;
              }}
            />
          </section>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-between">
          {editing ? (
            <Button
              variant="ghost"
              className={DELETE}
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  if (!(await confirmDelete(editing, onDelete))) return;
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
            <Button type="submit" form="payment-form" disabled={pending || typed === "0" || over || !paidOn}>
              <SaveIcon /> {editing ? "Save" : "Save payment"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
