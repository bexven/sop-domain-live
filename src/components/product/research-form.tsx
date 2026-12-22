"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, ExternalLinkIcon, PlusIcon, SaveIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import type { Priority } from "@/generated/prisma/enums";
import { BrandPicker } from "@/components/common/brand-picker";
import { Field, fieldA11y } from "@/components/common/field";
import { ChecklistPanel, type ChecklistItemDTO } from "@/components/task/checklist-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PRIORITIES, PRIORITY_LABELS } from "@/lib/domain/labels";
import { computeMargin, marginBand, rateForMethod, SHIPPING_METHOD_LABELS, shippingFromWeight, type ShippingMethodKey } from "@/lib/domain/margin";
import { formatBdt } from "@/lib/format";
import { researchBlockers } from "@/lib/domain/workflow";
import { submitResearchAction, updateResearchAction } from "@/lib/server/actions/product";
import { MarginCard } from "./margin-card";
import { ShippingMethodPicker } from "@/components/common/shipping-method-picker";
import { useUnsavedWarning } from "@/components/common/use-unsaved-warning";
import { cn } from "@/lib/utils";
import { PictureField } from "./picture-field";
import { SimilarProducts } from "./similar-products";

export type ResearchValues = {
  brandId: string;
  name: string;
  supplierUrl: string;
  imageUrl: string;
  chinaPriceBdt: string;
  weightKg: string;
  /** "" until the researcher picks Air or Sea. */
  shippingMethod: "" | ShippingMethodKey;
  sellingPriceBdt: string;
  problemSolved: string;
  referenceLinks: string[];
  priority: Priority;
  targetLaunchDate: string;
};

const clock = () => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date());

type Errors = Record<string, string[] | undefined>;

export function ResearchForm({
  productId,
  initial,
  checklist,
  rates,
  editable,
  brands,
  mode = "research",
  onDone,
  savedShippingBdt = null,
  frozenShipping = null,
}: {
  /** Shipping already saved on the product (older products were entered by hand, without a weight). */
  savedShippingBdt?: string | null;
  /** After research: the method and rate the product was submitted with (kept while the method stays). */
  frozenShipping?: { method: ShippingMethodKey | null; rate: string | null } | null;
  brands: { id: string; name: string; color: string; active: boolean }[];
  /** "admin": editing a product after research (no checklist / submit; changes are logged). */
  mode?: "research" | "admin";
  onDone?: () => void;
  productId: string;
  initial: ResearchValues;
  checklist: ChecklistItemDTO[];
  rates: { courierChargePct: string; healthyMarginPct: string; thinMarginPct: string; airRatePerKgBdt: string | null; seaRatePerKgBdt: string | null } | null;
  editable: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<ResearchValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, startTransition] = useTransition();
  // What the server has. A different object in `v` means there is something to save.
  const [saved, setSaved] = useState<ResearchValues>(v);
  // The version the server refused: not sent again until something changes.
  const [refused, setRefused] = useState<ResearchValues | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const dirty = v !== saved;

  const set = <K extends keyof ResearchValues>(key: K, value: ResearchValues[K]) => {
    setV((prev) => ({ ...prev, [key]: value }));
  };
  const money = (key: "chinaPriceBdt" | "weightKg" | "sellingPriceBdt") => (e: React.ChangeEvent<HTMLInputElement>) =>
    set(key, e.target.value.replace(/[^\d.]/g, ""));

  const method = v.shippingMethod || null;
  const ratePerKg =
    mode === "admin" && frozenShipping?.rate && method === frozenShipping.method
      ? frozenShipping.rate
      : rateForMethod(method, { air: rates?.airRatePerKgBdt ?? null, sea: rates?.seaRatePerKgBdt ?? null });
  // Shipping = weight × rate per kg. Without a weight, an Admin edit keeps the shipping already saved.
  const shipping = v.weightKg && method ? shippingFromWeight(v.weightKg, ratePerKg) : mode === "admin" ? savedShippingBdt : null;
  const margin = useMemo(
    () =>
      rates
        ? computeMargin({
            chinaPriceBdt: v.chinaPriceBdt || null,
            shippingPerUnitBdt: shipping,
            sellingPriceBdt: v.sellingPriceBdt || null,
            courierChargePct: rates.courierChargePct,
          })
        : null,
    [v.chinaPriceBdt, shipping, v.sellingPriceBdt, rates],
  );
  const band = margin?.marginPct && rates ? marginBand(margin.marginPct, rates) : null;

  const blockers = researchBlockers(
    {
      brandId: v.brandId,
      name: v.name,
      supplierUrl: v.supplierUrl,
      chinaPriceBdt: v.chinaPriceBdt,
      weightKg: v.weightKg,
      shippingMethod: v.shippingMethod,
      sellingPriceBdt: v.sellingPriceBdt,
  });

  async function save(values: ResearchValues, quiet = false): Promise<boolean> {
    const r = await updateResearchAction({ productId, ...values, referenceLinks: values.referenceLinks.map((l) => l.trim()).filter(Boolean) }).catch(() => null);
    if (!r?.ok) {
      setErrors(r?.fieldErrors ?? {});
      setRefused(values);
      if (!quiet) toast.error(r?.error ?? "Couldn't save. Check your connection and try again.");
      return false;
    }
    setErrors({});
    setRefused(null);
    setSaved(values);
    setSavedAt(clock());
    return true;
  }

  // Research saves by itself shortly after the last change (edits after research are logged old → new, so those stay manual).
  const autosave = editable && mode === "research" && dirty && v !== refused && !pending;
  useEffect(() => {
    if (!autosave) return;
    const t = setTimeout(() => void save(v, true), 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `save` only uses its arguments and setters
  }, [autosave, v]);
  useUnsavedWarning(editable && dirty);

  function onSave() {
    startTransition(async () => {
      if (await save(v)) {
        toast.success(mode === "admin" ? "Changes saved · logged on the timeline" : "Research saved");
        router.refresh();
        onDone?.();
      }
    });
  }

  function onSubmit() {
    startTransition(async () => {
      if (dirty && !(await save(v))) return;
      const r = await submitResearchAction({ productId });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(r.message ?? "Submitted");
      router.refresh();
    });
  }

  const err = (k: string) => errors[k]?.[0];
  const disabled = !editable || pending;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid gap-4">
        <section className="surface grid gap-4 rounded-panel p-4 sm:p-5" aria-label="Research details">
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-meta text-slate-700">Brand *</legend>
            <BrandPicker brands={brands.filter((b) => b.active || b.id === v.brandId)} value={v.brandId} onChange={(id) => set("brandId", id)} disabled={disabled} />
          </fieldset>
          <Field id="r-name" label="Product name *" error={err("name")}>
            <Input {...fieldA11y("r-name", err("name"))} value={v.name} onChange={(e) => set("name", e.target.value)} disabled={disabled} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-supplier" label="Supplier link *" hint="1688, AliExpress or other" error={err("supplierUrl")}>
              <div className="flex gap-2">
                <Input
                  {...fieldA11y("r-supplier", err("supplierUrl"), true)}
                  value={v.supplierUrl}
                  onChange={(e) => set("supplierUrl", e.target.value)}
                  placeholder="https://detail.1688.com/…"
                  inputMode="url"
                  disabled={disabled}
                />
                {v.supplierUrl.startsWith("http") ? (
                  <Button asChild size="icon" aria-label="Open supplier link">
                    <a href={v.supplierUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLinkIcon />
                    </a>
                  </Button>
                ) : null}
              </div>
            </Field>
            <PictureField id="r-image" value={v.imageUrl} onChange={(url) => set("imageUrl", url)} error={err("imageUrl")} disabled={disabled} />
          </div>
          {mode === "research" && editable ? <SimilarProducts name={v.name} supplierUrl={v.supplierUrl} excludeId={productId} /> : null}
          <ShippingMethodPicker
            value={v.shippingMethod}
            onChange={(m) => set("shippingMethod", m)}
            rates={{ AIR: rates?.airRatePerKgBdt ?? null, SEA: rates?.seaRatePerKgBdt ?? null }}
            error={err("shippingMethod")}
            disabled={disabled}
          />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MoneyField id="r-china" label="China price / unit *" unit="BDT" value={v.chinaPriceBdt} onChange={money("chinaPriceBdt")} error={err("chinaPriceBdt")} disabled={disabled} />
            <MoneyField
              id="r-weight"
              label="Weight / unit *"
              unit="kg"
              placeholder="e.g. 0.150"
              value={v.weightKg}
              onChange={money("weightKg")}
              error={err("weightKg")}
              disabled={disabled}
            />
            <Field
              id="r-ship"
              label="Shipping / unit"
              hint={
                !method
                  ? "Choose Air or Sea above"
                  : ratePerKg
                    ? `${SHIPPING_METHOD_LABELS[method]}: weight × ${formatBdt(ratePerKg)} per kg`
                    : `An Admin sets the ${SHIPPING_METHOD_LABELS[method].toLowerCase()} rate per kg in Settings`
              }
            >
              <div className="relative">
                <Input
                  {...fieldA11y("r-ship", undefined, true)}
                  value={shipping ?? ""}
                  readOnly
                  placeholder="—"
                  className="num cursor-default bg-slate-50 pr-12 text-slate-700"
                />
                <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-meta text-slate-500">BDT</span>
              </div>
            </Field>
            <MoneyField id="r-sell" label="Selling price *" unit="BDT" value={v.sellingPriceBdt} onChange={money("sellingPriceBdt")} error={err("sellingPriceBdt")} disabled={disabled} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="r-priority" label="Priority">
              <Select value={v.priority} onValueChange={(p) => set("priority", p as Priority)} disabled={disabled}>
                <SelectTrigger id="r-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRIORITY_LABELS[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field id="r-date" label="Target launch date" error={err("targetLaunchDate")}>
              <Input
                {...fieldA11y("r-date", err("targetLaunchDate"))}
                type="date"
                value={v.targetLaunchDate}
                onChange={(e) => set("targetLaunchDate", e.target.value)}
                disabled={disabled}
                className="num"
              />
            </Field>
          </div>
          <Field id="r-problem" label="Problem it solves" error={err("problemSolved")}>
            <Textarea {...fieldA11y("r-problem", err("problemSolved"))} rows={2} value={v.problemSolved} onChange={(e) => set("problemSolved", e.target.value)} disabled={disabled} />
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-meta text-slate-700">Reference links</legend>
            <p className="-mt-1 text-meta font-normal text-slate-500">Competitor ads, videos, listings</p>
            {v.referenceLinks.map((link, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={`Reference link ${i + 1}`}
                  aria-invalid={errors[`referenceLinks`] ? true : undefined}
                  value={link}
                  onChange={(e) => set("referenceLinks", v.referenceLinks.map((l, j) => (j === i ? e.target.value : l)))}
                  placeholder="https://…"
                  inputMode="url"
                  disabled={disabled}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove link ${i + 1}`}
                  onClick={() => set("referenceLinks", v.referenceLinks.filter((_, j) => j !== i))}
                  disabled={disabled}
                >
                  <XIcon />
                </Button>
              </div>
            ))}
            {err("referenceLinks") ? <p className="text-meta text-rose-700">Each reference must be a full https:// link.</p> : null}
            {editable ? (
              <Button
                type="button"
                variant="brandSoft"
                size="sm"
                className="w-fit"
                onClick={() => set("referenceLinks", [...v.referenceLinks, ""])}
                disabled={disabled || v.referenceLinks.length >= 20}
              >
                <PlusIcon /> Add link
              </Button>
            ) : null}
          </fieldset>
        </section>
      </div>

      <aside className="grid content-start gap-4">
        {rates ? (
          <MarginCard margin={margin} band={band} courierPct={rates.courierChargePct} />
        ) : (
          <div className="surface rounded-panel p-4 text-body text-amber-800">
            Margin settings aren&apos;t set yet. An Admin needs to fill in Settings → Rates &amp; margins.
          </div>
        )}
        {mode === "research" ? <ChecklistPanel items={checklist} editable={editable} optional /> : null}
        {editable && mode === "admin" ? (
          <div className="surface sticky bottom-3 grid gap-2 rounded-panel p-3">
            <p className="text-meta font-normal text-slate-600">Every change is logged on the timeline (old → new).</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onDone} disabled={pending} className="flex-1">
                Cancel
              </Button>
              <Button onClick={onSave} disabled={pending || !dirty} className="flex-1">
                <SaveIcon /> Save changes
              </Button>
            </div>
          </div>
        ) : null}
        {editable && mode === "research" ? (
          <div className="surface sticky bottom-3 grid gap-2 rounded-panel p-3">
            {blockers.length ? (
              <p className="text-meta font-normal text-slate-600">
                <span className="font-medium text-slate-800">Still needed:</span> {blockers.join(", ")}
              </p>
            ) : (
              <p className="text-meta font-normal text-emerald-800">Ready to submit. It goes to Product review for approval.</p>
            )}
            <p role="status" className={cn("text-meta font-normal", refused === v ? "text-rose-700" : "text-slate-500")}>
              {refused === v ? "Not saved: check the marked fields, or try Save draft." : dirty ? "Saving…" : savedAt ? <>Saved at <span className="num">{savedAt}</span></> : "Saves by itself as you type."}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={onSave} disabled={pending || !dirty} className="flex-1">
                <SaveIcon /> Save draft
              </Button>
              <Button onClick={onSubmit} disabled={pending || blockers.length > 0} className="flex-1">
                Submit <ArrowRightIcon />
              </Button>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function MoneyField({
  id,
  label,
  unit,
  value,
  onChange,
  error,
  disabled,
  hint,
  placeholder = "0.00",
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  disabled?: boolean;
  hint?: string;
  placeholder?: string;
}) {
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <div className="relative">
        <Input {...fieldA11y(id, error, Boolean(hint))} value={value} onChange={onChange} inputMode="decimal" className="num pr-12" placeholder={placeholder} disabled={disabled} />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-meta text-slate-500">{unit}</span>
      </div>
    </Field>
  );
}
