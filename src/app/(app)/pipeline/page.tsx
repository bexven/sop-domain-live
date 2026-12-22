import { Suspense } from "react";
import { AddProductButton } from "@/components/research/add-product-button";
import { canAddProduct, canAddRunningProduct } from "@/lib/domain/resources";
import { getBrands } from "@/lib/server/queries/product";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDownIcon, KanbanSquareIcon } from "lucide-react";
import type { ProductStage } from "@/generated/prisma/enums";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { STAGE_DOT } from "@/components/common/pills";
import { PipelineCard } from "@/components/pipeline/product-card";
import { ProductViewTabs } from "@/components/products/product-view-tabs";
import { PRIORITY_RANK, STAGE_LABELS, STAGES } from "@/lib/domain/labels";
import { can } from "@/lib/domain/permissions";
import { requireUser } from "@/lib/server/auth/current-user";
import { listProducts, type ProductRow } from "@/lib/server/queries/products";

export const metadata: Metadata = { title: "Pipeline" };

const CLOSED_LIMIT = 8;

const STAGE_TAG: Record<ProductStage, string> = {
  RESEARCH: "bg-sky-700",
  REVIEW: "bg-indigo-600",
  CREATIVE: "bg-violet-600",
  READY_TO_LAUNCH: "bg-amber-700",
  LIVE: "bg-emerald-700",
  COMPLETED: "bg-slate-500",
  KILLED: "bg-rose-600",
};

const CLOSED_STAGES: ProductStage[] = STAGES.filter((s) => s === "COMPLETED" || s === "KILLED");
const OPEN_STAGES = STAGES.filter((s) => !CLOSED_STAGES.includes(s));

function StageTag({ stage }: { stage: ProductStage }) {
  return <span className={`inline-flex h-[22px] items-center rounded-[5px] px-2 text-[11px] font-semibold tracking-[0.03em] whitespace-nowrap text-white uppercase ${STAGE_TAG[stage]}`}>{STAGE_LABELS[stage]}</span>;
}

export default async function PipelinePage() {
  const user = await requireUser();
  const products = await listProducts(user);
  const canCreate = canAddProduct(user);
  const brands = canCreate ? (await getBrands(user)).filter((b) => b.active) : [];
  const addButton = canCreate ? (
    <Suspense>
      <AddProductButton brands={brands} canResearch={can(user, "product.create")} canRunning={canAddRunningProduct(user)} />
    </Suspense>
  ) : null;

  const byStage = (stage: ProductStage): ProductRow[] => {
    const list = products.filter((p) => p.stage === stage);
    if (stage === "COMPLETED" || stage === "KILLED") return list; // most recently updated first
    return list.sort(
      (a, b) =>
        Number(b.overdue) - Number(a.overdue) ||
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] ||
        (a.nextDueAt ?? "9").localeCompare(b.nextDueAt ?? "9"),
    );
  };

  return (
    <>
      <PageHeader title="Pipeline" description="Every product by stage. Click a card to open it." actions={addButton} />
      <ProductViewTabs current="board" count={products.length} />
      {products.length === 0 ? (
        <EmptyState
          icon={KanbanSquareIcon}
          title="The pipeline is empty"
          description="Once someone adds a product with “Add Product” it appears here and moves through Research, Creative, Ready to Launch and Live."
          action={addButton ?? undefined}
        />
      ) : (
        <>
        {/* Phones: one stage under another; stages with products open, empty ones collapse to a line. */}
        <div className="grid gap-2 md:hidden">
          {STAGES.map((stage) => {
            const all = byStage(stage);
            const closed = stage === "COMPLETED" || stage === "KILLED";
            const shown = closed ? all.slice(0, CLOSED_LIMIT) : all;
            return (
              <details key={stage} open={all.length > 0 && !closed} className="group rounded-panel bg-[#f7f8f9] p-1.5 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-control px-1.5 py-1.5 text-body font-semibold text-slate-800">
                  <span className={`size-2 rounded-full ${STAGE_DOT[stage]}`} aria-hidden />
                  {STAGE_LABELS[stage]}
                  <span className="num ml-auto text-meta text-slate-500">{all.length}</span>
                  <ChevronDownIcon className="size-4 text-slate-400 transition-transform duration-200 group-open:rotate-180" aria-hidden />
                </summary>
                {all.length ? (
                  <ul className="mt-1.5 grid gap-2">
                    {shown.map((p) => (
                      <li key={p.id}>
                        <PipelineCard p={p} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="px-2 py-2 text-meta font-normal text-slate-500">Nothing here</p>
                )}
                {closed && all.length > CLOSED_LIMIT ? (
                  <Link href={`/products?stage=${stage}`} className="mt-2 block px-2 py-1.5 text-center text-meta text-indigo-700 hover:underline">
                    View all {all.length} in Products
                  </Link>
                ) : null}
              </details>
            );
          })}
        </div>
        {/* Desktop: the stages in progress side by side (empty ones stay slim so all fit a laptop); finished products fold below. */}
        <div className="-mx-4 relative hidden overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 md:block">
          <div className="grid gap-3" style={{ gridTemplateColumns: OPEN_STAGES.map((s) => (byStage(s).length ? "minmax(11.75rem, 1fr)" : "minmax(9.5rem, 0.6fr)")).join(" ") }}>
            {OPEN_STAGES.map((stage) => {
              const all = byStage(stage);
              return (
                <section key={stage} aria-labelledby={`col-${stage}`} className="flex min-w-0 flex-col rounded-panel bg-[#f7f8f9] p-1.5">
                  <h2 id={`col-${stage}`} className="flex items-center gap-2 px-1.5 pt-1 pb-2">
                    <StageTag stage={stage} />
                    <span className="num text-meta text-slate-500">{all.length}</span>
                  </h2>
                  <ul className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
                    {all.map((p) => (
                      <li key={p.id}>
                        <PipelineCard p={p} />
                      </li>
                    ))}
                  </ul>
                  {all.length === 0 ? <p className="px-2 py-6 text-center text-meta font-normal text-slate-500">Nothing here</p> : null}
                </section>
              );
            })}
          </div>
          <div className="mt-3 grid gap-2">
            {CLOSED_STAGES.map((stage) => {
              const all = byStage(stage);
              if (all.length === 0) return null;
              return (
                <details key={stage} className="group rounded-panel bg-[#f7f8f9] p-1.5 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer list-none items-center gap-2 rounded-control px-1.5 py-1.5 outline-none hover:bg-slate-900/[0.035] focus-visible:ring-2 focus-visible:ring-ring">
                    <ChevronDownIcon className="size-4 -rotate-90 text-slate-500 transition-transform duration-200 group-open:rotate-0" aria-hidden />
                    <StageTag stage={stage} />
                    <span className="num text-meta text-slate-500">{all.length}</span>
                  </summary>
                  <ul className="mt-1.5 grid grid-cols-2 gap-1.5 lg:grid-cols-3 xl:grid-cols-4">
                    {all.slice(0, CLOSED_LIMIT).map((p) => (
                      <li key={p.id} className="min-w-0">
                        <PipelineCard p={p} />
                      </li>
                    ))}
                  </ul>
                  {all.length > CLOSED_LIMIT ? (
                    <Link href={`/products?stage=${stage}`} className="mt-2 block px-2 py-1.5 text-center text-meta text-indigo-700 hover:underline">
                      View all {all.length} in Products
                    </Link>
                  ) : null}
                </details>
              );
            })}
          </div>
        </div>
        </>
      )}
    </>
  );
}
