"use client";

import { useState, useTransition } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CircleDollarSignIcon, PencilIcon, PlusIcon, ReceiptIcon, SaveIcon, ScaleIcon, Trash2Icon, WalletIcon } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CURRENCIES, money, shiftMonth, type BillState } from "@/lib/domain/ad-budget";
import { formatBdt, formatDate, formatUsd } from "@/lib/format";
import { deleteAccountAction, deleteFundAction, deleteProviderAction, saveAccountAction, saveProviderAction } from "@/lib/server/actions/ad-budget";
import type { AdBudget } from "@/lib/server/queries/ad-budget";
import { cn } from "@/lib/utils";
import { ChangeLog } from "./change-log";
import { FundDialog } from "./fund-dialog";
import { PaymentDialog, removePayment, type Fund, type Payment } from "./payment-dialog";
import { ViewTabs } from "@/components/common/list-view";
import { useNavRouter } from "@/components/shell/nav-progress";

export type Tab = "overview" | "spend" | "history" | "log" | "accounts";

/** Which window is open: a fund (null = new) or a payment on a fund (null = new). */
type Open = { kind: "fund"; fund: Fund | null } | { kind: "payment"; fund: Fund; payment: Payment | null };

const d = (day: string) => formatDate(new Date(`${day}T00:00:00Z`));
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export function AdBudgetView({ data, tab, canManage }: { data: AdBudget; tab: Tab; canManage: boolean }) {
  const router = useNavRouter();
  const [open, setOpen] = useState<Open | null>(null);
  const go = (t: Tab, month = data.month) => router.push(`/ad-budget?tab=${t}&month=${month}`, { scroll: false });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <ViewTabs
        label="Ad budget"
        tabs={(
          [
            ["overview", "Overview"],
            ["spend", "Ad spend"],
            ["history", "History"],
            ["log", "Change log"],
            ["accounts", "Accounts"],
          ] as const
        ).map(([k, label]) => ({ key: k, label, href: `/ad-budget?tab=${k}&month=${data.month}`, current: tab === k }))}
        right={tab === "overview" ? <MonthSwitcher month={data.month} onChange={(m) => go(tab, m)} /> : undefined}
      />
      {tab === "overview" ? <Overview data={data} canManage={canManage} onOpen={setOpen} /> : null}
      {tab === "spend" ? <Spend data={data} /> : null}
      {tab === "history" ? <History data={data} canManage={canManage} onOpen={setOpen} /> : null}
      {tab === "log" ? <ChangeLog log={data.log} /> : null}
      {tab === "accounts" ? <Accounts data={data} canManage={canManage} /> : null}
      {open?.kind === "fund" ? <FundDialog key={open.fund?.id ?? "new"} data={data} fund={open.fund} onClose={() => setOpen(null)} /> : null}
      {open?.kind === "payment" ? <PaymentDialog key={open.payment?.id ?? "new"} fund={open.fund} payment={open.payment} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

/** ‹ November 2026 › — clear on every screen (the browser's month field hid its calendar icon). */
function MonthSwitcher({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  return (
    <div className="surface inline-flex items-center gap-1 rounded-control p-1" role="group" aria-label="Month">
      <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-36 text-center text-body font-medium text-slate-900">{monthLabel(month)}</span>
      <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRightIcon />
      </Button>
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, tone = "text-slate-500", alert }: { icon: typeof WalletIcon; label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string; alert?: boolean }) {
  return (
    <div className={cn("surface rounded-panel p-4", alert && "ring-1 ring-rose-200")}>
      <p className="flex items-center gap-2 text-meta text-slate-600">
        <Icon className={cn("size-4", tone)} aria-hidden /> {label}
      </p>
      <div className={cn("num mt-1.5 text-[24px] leading-tight font-semibold tracking-tight", alert ? "text-rose-700" : "text-slate-900")}>{value}</div>
      {sub ? <div className="mt-1 text-meta font-normal text-slate-600">{sub}</div> : null}
    </div>
  );
}

function Overview({ data, canManage, onOpen }: { data: AdBudget; canManage: boolean; onOpen: (o: Open) => void }) {
  const o = data.overview;
  const funds = data.funds.filter((f) => f.receivedOn.slice(0, 7) === data.month);
  return (
    <>
      <section aria-label="This month" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={ReceiptIcon} tone="text-indigo-600" label="Ad fund cost this month" value={formatBdt(o.monthCost.totalBdt)} sub={<CostParts cost={o.monthCost} />} />
        <Tile
          icon={ScaleIcon}
          tone={o.settled ? "text-emerald-600" : "text-rose-600"}
          label="Provider balance"
          alert={!o.settled}
          value={o.settled ? "Settled" : formatBdt(o.owedBdt)}
          sub={o.settled ? "Every bill is paid" : `Left to pay the provider on ${o.unpaidCount} bill${o.unpaidCount === 1 ? "" : "s"}`}
        />
        <Tile icon={WalletIcon} tone="text-emerald-600" label="Received · BDT accounts" value={formatBdt(o.monthReceivedByCurrency.BDT ?? 0)} sub={monthLabel(data.month)} />
        <Tile icon={WalletIcon} tone="text-sky-600" label="Received · USD accounts" value={formatUsd(o.monthReceivedByCurrency.USD ?? 0)} sub={monthLabel(data.month)} />
      </section>

      <section aria-labelledby="funds-h" className="mt-4 grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="funds-h" className="text-section text-slate-900">
            Ad funds · {monthLabel(data.month)} <span className="num text-meta text-slate-500">{funds.length}</span>
          </h2>
          {canManage ? (
            <Button onClick={() => onOpen({ kind: "fund", fund: null })} disabled={data.accounts.length === 0}>
              <PlusIcon /> Record Ad Fund
            </Button>
          ) : null}
        </div>
        {data.accounts.length === 0 && canManage ? <p className="text-meta font-normal text-slate-500">Add your ad accounts first (Accounts tab).</p> : null}
        {funds.length === 0 ? (
          <p className="surface rounded-panel px-4 py-6 text-center text-body text-slate-600">No ad funds recorded this month. Use “Record Ad Fund” each time the provider loads an account.</p>
        ) : (
          <ul className="grid gap-2">
            {funds.map((f) => (
              <FundRow key={f.id} f={f} canManage={canManage} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </section>

      {data.providerBalances.length > 1 ? (
        <section aria-labelledby="prov-h" className="grid gap-2">
          <h2 id="prov-h" className="text-section text-slate-900">
            By provider
          </h2>
          <ul className="surface divide-y divide-slate-100 rounded-panel">
            {data.providerBalances.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
                <span className="min-w-40 font-medium text-slate-900">{p.name}</span>
                <span className="text-meta text-slate-600">
                  Paid <span className="num font-medium text-slate-900">{formatBdt(p.paidBdt)}</span>
                </span>
                <span className={cn("ml-auto text-meta", p.settled ? "text-emerald-700" : "text-rose-700")}>{p.settled ? "Settled" : `We owe ${formatBdt(p.owedBdt)}`}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

const BILL_STATE: Record<BillState, { label: string; pill: string; ring: string }> = {
  paid: { label: "Paid", pill: "bg-emerald-50 text-emerald-800 ring-emerald-200", ring: "ring-emerald-200" },
  part: { label: "Part paid", pill: "bg-amber-50 text-amber-800 ring-amber-200", ring: "ring-amber-300" },
  unpaid: { label: "Not paid", pill: "bg-rose-50 text-rose-700 ring-rose-200", ring: "ring-rose-200" },
};

function FundRow({ f, canManage, onOpen }: { f: Fund; canManage: boolean; onOpen: (o: Open) => void }) {
  const router = useNavRouter();
  const [pending, startTransition] = useTransition();
  const state = BILL_STATE[f.state];
  function remove() {
    const paid = f.payments.length ? ` Its ${f.payments.length === 1 ? "payment" : `${f.payments.length} payments`} (${formatBdt(f.paidBdt)}) will be deleted too.` : "";
    if (!window.confirm(`Delete ad fund #${f.number} (${formatBdt(f.billBdt)})?${paid} The change log keeps the details.`)) return;
    startTransition(async () => {
      const r = await deleteFundAction({ id: f.id });
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });
  }
  return (
    <li className={cn("surface grid gap-2.5 rounded-panel p-4 ring-1 ring-inset", state.ring)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="num text-meta text-slate-500">#{f.number}</span>
        <span className="num text-body text-slate-700">{d(f.receivedOn)}</span>
        <span className="font-medium text-slate-900">{f.provider}</span>
        <span className="num text-section text-slate-900">{formatBdt(f.billBdt)}</span>
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta ring-1 ring-inset", state.pill)}>
          <CircleDollarSignIcon className="size-3.5" aria-hidden /> {state.label}
          {f.state === "part" ? <span className="num"> · {formatBdt(f.dueBdt)} left</span> : null}
        </span>
        {canManage ? (
          <span className="ml-auto flex flex-wrap items-center gap-1">
            {f.state === "paid" ? null : (
              <Button size="sm" variant="outline" disabled={pending} onClick={() => onOpen({ kind: "payment", fund: f, payment: null })}>
                <PlusIcon /> {f.state === "part" ? "Pay the rest" : "Add payment"}
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={pending} aria-label={`Edit ad fund ${f.number}`} onClick={() => onOpen({ kind: "fund", fund: f })}>
              <PencilIcon /> Edit
            </Button>
            <Button size="sm" variant="ghost" className="text-rose-700 hover:bg-rose-50 hover:text-rose-800" disabled={pending} aria-label={`Delete ad fund ${f.number}`} onClick={remove}>
              <Trash2Icon /> Delete
            </Button>
          </span>
        ) : null}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {f.credits.map((c) => (
          <li key={c.id} className="rounded-control bg-slate-50 px-2.5 py-1 text-meta text-slate-700 ring-1 ring-slate-900/[0.04] ring-inset">
            {c.accountName}: <span className="num font-semibold text-slate-900">{money(c.amount, c.currency)}</span>
            {c.currency !== "BDT" && f.usdRate ? <span className="num text-slate-500"> × {f.usdRate} = {formatBdt(c.billBdt)}</span> : null}
          </li>
        ))}
        {Number(f.feeBdt) ? (
          <li className="rounded-control bg-slate-50 px-2.5 py-1 text-meta text-slate-700 ring-1 ring-slate-900/[0.04] ring-inset">
            Fee: <span className="num font-semibold text-slate-900">{formatBdt(f.feeBdt)}</span>
          </li>
        ) : null}
      </ul>
      {f.reference || f.note ? (
        <p className="text-meta font-normal text-slate-600">
          {f.reference ? <span className="num">Ref {f.reference}</span> : null}
          {f.reference && f.note ? " · " : ""}
          {f.note}
        </p>
      ) : null}
      {f.payments.length ? (
        <ul aria-label={`Payments on ad fund ${f.number}`} className="divide-y divide-slate-900/[0.06] rounded-control bg-slate-50 ring-1 ring-slate-900/[0.04] ring-inset">
          {f.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-1.5 text-meta text-slate-700">
              <span className="font-normal">Paid</span>
              <span className="num font-semibold text-emerald-800">{formatBdt(p.amountBdt)}</span>
              <span className="num">{d(p.paidOn)}</span>
              {p.reference ? <span className="num font-normal text-slate-600">Ref {p.reference}</span> : null}
              {p.note ? <span className="font-normal [overflow-wrap:anywhere] text-slate-600">{p.note}</span> : null}
              {canManage ? (
                <span className="ml-auto flex items-center">
                  <Button size="icon-sm" variant="ghost" disabled={pending} title="Edit payment" aria-label={`Edit the ${formatBdt(p.amountBdt)} payment on ad fund ${f.number}`} onClick={() => onOpen({ kind: "payment", fund: f, payment: p })}>
                    <PencilIcon />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    disabled={pending}
                    title="Delete payment"
                    aria-label={`Delete the ${formatBdt(p.amountBdt)} payment on ad fund ${f.number}`}
                    onClick={() =>
                      startTransition(async () => {
                        if (await removePayment(f, p)) router.refresh();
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
      ) : null}
    </li>
  );
}

type Cost = AdBudget["overview"]["monthCost"];

/** "BDT ৳10,000 + USD $500 = ৳62,000 + fee ৳500": how the BDT total is made up. */
function CostParts({ cost }: { cost: Cost }) {
  const parts: React.ReactNode[] = [];
  if (Number(cost.bdtBdt)) parts.push(<span key="bdt">BDT accounts <span className="num">{formatBdt(cost.bdtBdt)}</span></span>);
  for (const [cur, amt] of Object.entries(cost.foreignByCurrency)) {
    parts.push(
      <span key={cur}>
        {cur} <span className="num">{money(amt, cur)}</span> = <span className="num">{formatBdt(cost.foreignBdtByCurrency[cur] ?? "0")}</span>
      </span>,
    );
  }
  if (Number(cost.feeBdt)) parts.push(<span key="fee">fee <span className="num">{formatBdt(cost.feeBdt)}</span></span>);
  if (parts.length === 0) return <>Nothing recorded yet</>;
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i ? " + " : ""}
          {p}
        </span>
      ))}
    </>
  );
}

function HistoryPill({ kind, part }: { kind: AdBudget["history"][number]["kind"]; part?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-meta whitespace-nowrap ring-1 ring-inset",
        kind === "paid" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : kind === "fee" ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-sky-50 text-sky-800 ring-sky-200",
      )}
    >
      {kind === "paid" ? (part ? "Part payment" : "Paid to provider") : kind === "fee" ? "Provider fee" : "Fund received"}
    </span>
  );
}

/** Every transaction (account credits, provider fees, payments to the provider), newest first, by month. */
function History({ data, canManage, onOpen }: { data: AdBudget; canManage: boolean; onOpen: (o: Open) => void }) {
  /** Credits and fees belong to the fund; a payment opens on its own. Both windows can edit and delete. */
  const editButton = (e: AdBudget["history"][number]) => {
    const fund = data.funds.find((f) => f.number === e.fundNumber);
    if (!canManage || !fund) return null;
    const payment = e.kind === "paid" ? fund.payments.find((p) => `p-${p.id}` === e.key) : null;
    return (
      <Button
        size="icon-sm"
        variant="ghost"
        title={payment ? "Edit payment" : `Edit ad fund #${fund.number}`}
        aria-label={payment ? `Edit the ${formatBdt(payment.amountBdt)} payment on ad fund ${fund.number}` : `Edit ad fund ${fund.number}`}
        onClick={() => onOpen(payment ? { kind: "payment", fund, payment } : { kind: "fund", fund })}
      >
        <PencilIcon />
      </Button>
    );
  };
  if (data.history.length === 0) {
    return <p className="surface rounded-panel px-4 py-8 text-center text-body text-slate-600">Every fund loaded into an ad account and every payment to the provider will be listed here. Record an ad fund on the Overview to start.</p>;
  }
  const months = [...new Set(data.history.map((e) => e.date.slice(0, 7)))];
  return (
    <div className="grid gap-5">
      {months.map((m) => {
        const rows = data.history.filter((e) => e.date.slice(0, 7) === m);
        const loaded = rows.filter((e) => e.kind !== "paid").reduce((s, e) => s + Number(e.bdt), 0);
        const paid = rows.filter((e) => e.kind === "paid").reduce((s, e) => s + Number(e.bdt), 0);
        return (
          <section key={m} aria-labelledby={`h-${m}`} className="grid gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id={`h-${m}`} className="text-section text-slate-900">
                {monthLabel(m)}
              </h2>
              <p className="text-meta font-normal text-slate-600">
                Funds + fees <span className="num font-semibold text-slate-900">{formatBdt(loaded)}</span> · Paid to provider{" "}
                <span className="num font-semibold text-emerald-800">{formatBdt(paid)}</span>
              </p>
            </div>
            <ul className="surface divide-y divide-slate-900/[0.06] rounded-panel md:hidden">
              {rows.map((e) => (
                <li key={e.key} className="grid gap-1 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <HistoryPill kind={e.kind} part={e.kind === "paid" && e.part} />
                    <span className={cn("num ml-auto text-body font-semibold", e.kind === "paid" ? "text-emerald-800" : "text-slate-900")}>
                      {e.kind === "paid" ? "− " : ""}
                      {formatBdt(e.bdt)}
                    </span>
                    {editButton(e)}
                  </div>
                  <p className="text-body text-slate-800">{e.kind === "credit" ? e.accountName : e.kind === "paid" ? e.accountNames.join(", ") : "Provider fee"}</p>
                  <p className="text-meta font-normal text-slate-600">
                    <span className="num">{d(e.date)}</span> · {e.provider} · <span className="num">#{e.fundNumber}</span>
                    {e.kind === "credit" && e.currency !== "BDT" ? (
                      <span className="num">
                        {" "}
                        · {money(e.amount, e.currency)}
                        {e.rate ? ` × ${Number(e.rate)}` : ""}
                      </span>
                    ) : null}
                    {e.kind === "paid" && e.reference ? <span className="num"> · Ref {e.reference}</span> : null}
                  </p>
                </li>
              ))}
            </ul>
            <div className="surface relative hidden overflow-x-auto rounded-panel md:block">
              <table className="w-full min-w-[640px] text-left text-body">
                <thead className="border-b border-slate-900/[0.06] bg-slate-50/70 text-meta text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">Date</th>
                    <th scope="col" className="px-3 py-2 font-medium">Transaction</th>
                    <th scope="col" className="px-3 py-2 font-medium">Ad account</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Amount</th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">BDT</th>
                    {canManage ? (
                      <th scope="col" className="w-12 py-2 pr-3">
                        <span className="sr-only">Edit</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/[0.06]">
                  {rows.map((e) => (
                    <tr key={e.key}>
                      <td className="num px-4 py-2.5 whitespace-nowrap text-slate-700">{d(e.date)}</td>
                      <td className="px-3 py-2.5">
                        <HistoryPill kind={e.kind} part={e.kind === "paid" && e.part} />
                        <span className="ml-2 text-meta font-normal text-slate-600">
                          {e.provider} · <span className="num">#{e.fundNumber}</span>
                          {e.kind === "paid" && e.reference ? <span className="num"> · Ref {e.reference}</span> : null}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-800">{e.kind === "credit" ? e.accountName : e.kind === "paid" ? e.accountNames.join(", ") : "—"}</td>
                      <td className="num px-3 py-2.5 text-right whitespace-nowrap text-slate-700">
                        {e.kind === "credit" ? (
                          <>
                            {money(e.amount, e.currency)}
                            {e.rate ? <span className="text-slate-500"> × {Number(e.rate)}</span> : null}
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={cn("num px-4 py-2.5 text-right font-semibold whitespace-nowrap", e.kind === "paid" ? "text-emerald-800" : "text-slate-900")}>
                        {e.kind === "paid" ? "− " : ""}
                        {formatBdt(e.bdt)}
                      </td>
                      {canManage ? <td className="py-1 pr-3 text-right">{editButton(e)}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Ad spend = what the ad funds cost, month by month (automatic from Record Ad Fund). */
function Spend({ data }: { data: AdBudget }) {
  if (data.monthly.length === 0) {
    return <p className="surface rounded-panel px-4 py-8 text-center text-body text-slate-600">Monthly ad spend appears here automatically once ad funds are recorded on the Overview.</p>;
  }
  return (
    <ul className="grid gap-3">
      {data.monthly.map((m) => (
        <li key={m.month} className="surface grid gap-3 rounded-panel p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-section text-slate-900">{monthLabel(m.month)}</h2>
            <span className="num text-[20px] font-semibold text-slate-900">{formatBdt(m.totalBdt)}</span>
          </div>
          <p className="text-meta font-normal text-slate-600">
            <CostParts cost={m.cost} />
          </p>
          <div className="flex flex-wrap gap-2 text-meta">
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-800 ring-1 ring-emerald-200 ring-inset">
              Paid <span className="num">{formatBdt(m.paidBdt)}</span>
            </span>
            {Number(m.unpaidBdt) ? (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 ring-1 ring-rose-200 ring-inset">
                Left to pay <span className="num">{formatBdt(m.unpaidBdt)}</span>
              </span>
            ) : null}
            {Number(m.feeBdt) ? (
              <span className="rounded-full bg-slate-50 px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 ring-inset">
                Fees <span className="num">{formatBdt(m.feeBdt)}</span>
              </span>
            ) : null}
            {Object.entries(m.receivedByCurrency).map(([cur, amt]) => (
              <span key={cur} className="rounded-full bg-slate-50 px-2 py-0.5 text-slate-700 ring-1 ring-slate-200 ring-inset">
                Loaded {cur} <span className="num">{money(amt, cur)}</span>
              </span>
            ))}
          </div>
          <ul className="grid gap-1 border-t border-slate-100 pt-2">
            {m.byAccount.map((a) => (
              <li key={a.accountId} className="flex items-center justify-between gap-2 text-body">
                <span className="text-slate-700">{a.name}</span>
                <span className="num font-medium text-slate-900">{formatBdt(a.billBdt)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Accounts({ data, canManage }: { data: AdBudget; canManage: boolean }) {
  const router = useNavRouter();
  const [pending, startTransition] = useTransition();
  const [acc, setAcc] = useState({ name: "", currency: "BDT", providerId: data.providers[0]?.id ?? "" });
  const [provider, setProvider] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    startTransition(async () => {
      const r = await fn();
      if (r.ok) {
        toast.success(r.message ?? "Saved");
        after?.();
        router.refresh();
      } else toast.error(r.error);
    });
  return (
    <div className="grid gap-5">
      {canManage ? (
        <div className="grid gap-3 lg:grid-cols-2">
          <section aria-label="Add ad account" className="surface grid gap-3 rounded-panel p-4">
            <h2 className="text-section text-slate-900">Add ad account</h2>
            <AccountFields v={acc} onChange={setAcc} providers={data.providers} idPrefix="new" />
            <Button className="w-fit" disabled={pending || acc.name.trim().length < 2} onClick={() => run(() => saveAccountAction({ ...acc, providerId: acc.providerId || null }), () => setAcc({ ...acc, name: "" }))}>
              <PlusIcon /> Add account
            </Button>
          </section>
          <section aria-label="Add provider" className="surface grid content-start gap-3 rounded-panel p-4">
            <h2 className="text-section text-slate-900">Add fund provider</h2>
            <div className="flex gap-2">
              <Input aria-label="Provider name" value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Third-party provider name" />
              <Button disabled={pending || provider.trim().length < 2} onClick={() => run(() => saveProviderAction({ name: provider }), () => setProvider(""))}>
                <PlusIcon /> Add
              </Button>
            </div>
            {data.providers.length ? (
              <ul className="divide-y divide-slate-900/[0.06]">
                {data.providers.map((p) => (
                  <ProviderRow key={p.id + p.name} p={p} pending={pending} run={run} />
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      ) : null}
      {data.accounts.length === 0 ? (
        <p className="surface rounded-panel px-4 py-6 text-center text-body text-slate-600">No ad accounts yet. Add your BDT and USD ad accounts above.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {data.accounts.map((a) =>
            editing === a.id ? (
              <AccountEditor key={a.id} account={a} providers={data.providers} onDone={() => setEditing(null)} />
            ) : (
              <li key={a.id} className={cn("surface grid content-start gap-1 rounded-panel p-4", !a.active && "bg-slate-50")}>
                <p className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{a.name}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-meta text-slate-700">{a.currency}</span>
                </p>
                <p className="text-meta font-normal text-slate-600">
                  {a.providerName ?? "No provider"}
                  {a.active ? "" : " · inactive"}
                </p>
                <p className="mt-1 text-meta text-slate-600">
                  Loaded in total <span className="num text-body font-medium text-slate-900">{money(a.credited, a.currency)}</span>
                </p>
                {canManage ? (
                  <span className="mt-1 flex gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Edit ${a.name}`} onClick={() => setEditing(a.id)}>
                      <PencilIcon /> Edit
                    </Button>
                    {a.inUse ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                        disabled={pending}
                        aria-label={`Delete ${a.name}`}
                        onClick={() => window.confirm(`Delete the ad account ${a.name}?`) && run(() => deleteAccountAction({ id: a.id }))}
                      >
                        <Trash2Icon /> Delete
                      </Button>
                    )}
                  </span>
                ) : null}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

type Run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) => void;

/** A provider can be renamed; it can only be deleted while no fund or account uses it. */
function ProviderRow({ p, pending, run }: { p: AdBudget["providers"][number]; pending: boolean; run: Run }) {
  const [name, setName] = useState<string | null>(null);
  if (name !== null) {
    return (
      <li className="flex items-center gap-2 py-1.5">
        <Input aria-label={`New name for ${p.name}`} value={name} onChange={(e) => setName(e.target.value)} autoFocus className="h-8" />
        <Button size="sm" disabled={pending || name.trim().length < 2} onClick={() => run(() => saveProviderAction({ providerId: p.id, name }), () => setName(null))}>
          Save
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setName(null)}>
          Cancel
        </Button>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-1 py-1 text-body text-slate-800">
      <span className="min-w-0 flex-1 truncate">{p.name}</span>
      <Button size="icon-sm" variant="ghost" title="Rename" aria-label={`Rename ${p.name}`} onClick={() => setName(p.name)}>
        <PencilIcon />
      </Button>
      {p.inUse ? null : (
        <Button
          size="icon-sm"
          variant="ghost"
          className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
          title="Delete"
          disabled={pending}
          aria-label={`Delete ${p.name}`}
          onClick={() => window.confirm(`Delete the provider ${p.name}?`) && run(() => deleteProviderAction({ id: p.id }))}
        >
          <Trash2Icon />
        </Button>
      )}
    </li>
  );
}

type AccountValues = { name: string; currency: string; providerId: string };

function AccountFields({ v, onChange, providers, idPrefix }: { v: AccountValues; onChange: (v: AccountValues) => void; providers: AdBudget["providers"]; idPrefix: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[1.5fr_0.8fr_1.2fr]">
      <Field id={`${idPrefix}-name`} label="Account name">
        <Input id={`${idPrefix}-name`} value={v.name} onChange={(e) => onChange({ ...v, name: e.target.value })} placeholder="e.g. Timtom USD 1" />
      </Field>
      <Field id={`${idPrefix}-cur`} label="Currency">
        <Select value={v.currency} onValueChange={(c) => onChange({ ...v, currency: c })}>
          <SelectTrigger id={`${idPrefix}-cur`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[...new Set([...CURRENCIES, v.currency])].map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field id={`${idPrefix}-prov`} label="Provider">
        <Select value={v.providerId || "none"} onValueChange={(id) => onChange({ ...v, providerId: id === "none" ? "" : id })}>
          <SelectTrigger id={`${idPrefix}-prov`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Not set</SelectItem>
            {providers.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
    </div>
  );
}

function AccountEditor({ account, providers, onDone }: { account: AdBudget["accounts"][number]; providers: AdBudget["providers"]; onDone: () => void }) {
  const router = useNavRouter();
  const [v, setV] = useState<AccountValues>({ name: account.name, currency: account.currency, providerId: account.providerId ?? "" });
  const [active, setActive] = useState(account.active);
  const [pending, startTransition] = useTransition();
  return (
    <li className="surface grid gap-3 rounded-panel p-4 ring-2 ring-indigo-200 sm:col-span-2 lg:col-span-3">
      <AccountFields v={v} onChange={setV} providers={providers} idPrefix={`ed-${account.id}`} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex cursor-pointer items-center gap-2 text-body text-slate-800">
          <input type="checkbox" className="size-4 accent-indigo-600" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active
        </label>
        <span className="ml-auto flex gap-2">
          <Button variant="outline" size="sm" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending || v.name.trim().length < 2}
            onClick={() =>
              startTransition(async () => {
                const r = await saveAccountAction({ accountId: account.id, name: v.name, currency: v.currency, providerId: v.providerId || null, active });
                if (r.ok) {
                  toast.success(r.message ?? "Saved");
                  onDone();
                  router.refresh();
                } else toast.error(r.error);
              })
            }
          >
            <SaveIcon /> Save
          </Button>
        </span>
      </div>
    </li>
  );
}
