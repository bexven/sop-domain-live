"use client";

import { useState, useTransition } from "react";
import { PlusIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { updateDaysOffAction } from "@/lib/server/actions/settings";
import { SettingsCard } from "./settings-card";

/** Saturday first, like the work week here. */
const DAYS = [
  [6, "Saturday"],
  [0, "Sunday"],
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
] as const;
const nice = (d: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(`${d}T00:00:00Z`));

export function DaysOffForm({ initial }: { initial: { weekly: number[]; holidays: string[] } }) {
  const [weekly, setWeekly] = useState(initial.weekly);
  const [holidays, setHolidays] = useState(initial.holidays);
  const [day, setDay] = useState("");
  const [pending, start] = useTransition();
  const add = () => {
    if (!day) return;
    setHolidays((h) => [...new Set([...h, day])].sort());
    setDay("");
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await updateDaysOffAction({ weekly, holidays });
          if (r.ok) toast.success(r.message);
          else toast.error(r.fieldErrors?.weekly?.[0] ?? r.error);
        });
      }}
    >
      <SettingsCard
        title="Days off"
        description="Automatic due dates skip these days. Tasks that already have a due date keep it."
        footer={
          <Button type="submit" disabled={pending}>
            Save days off
          </Button>
        }
      >
        <div className="grid gap-5">
          <fieldset>
            <legend className="mb-2 text-meta text-slate-700">Every week</legend>
            <div className="flex flex-wrap gap-2">
              {DAYS.map(([n, label]) => (
                <label key={n} className="flex cursor-pointer items-center gap-2 rounded-control border border-slate-200 bg-white px-3 py-2 text-body hover:bg-slate-50">
                  <Checkbox checked={weekly.includes(n)} onCheckedChange={(v) => setWeekly((w) => (v === true ? [...w, n] : w.filter((x) => x !== n)))} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-2">
            <label htmlFor="holiday" className="text-meta text-slate-700">
              Holidays
            </label>
            {holidays.length ? (
              <ul className="flex flex-wrap gap-1.5">
                {holidays.map((h) => (
                  <li key={h} className="num inline-flex items-center gap-1 rounded-control bg-slate-100 py-0.5 pr-0.5 pl-2.5 text-body text-slate-800">
                    {nice(h)}
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${nice(h)}`} onClick={() => setHolidays((x) => x.filter((y) => y !== h))}>
                      <XIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-meta font-normal text-slate-500">No holidays added yet.</p>
            )}
            <div className="flex gap-2">
              <Input id="holiday" type="date" value={day} onChange={(e) => setDay(e.target.value)} className="num w-44" />
              <Button type="button" variant="outline" onClick={add} disabled={!day}>
                <PlusIcon /> Add
              </Button>
            </div>
          </div>
        </div>
      </SettingsCard>
    </form>
  );
}
