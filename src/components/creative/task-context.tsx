"use client";

import { ExternalLinkIcon, FactoryIcon, GlobeIcon, LibraryIcon } from "lucide-react";
import { LinkCard } from "@/components/common/link-card";
import { Thumbnail } from "@/components/common/thumbnail";
import { BriefPanel } from "@/components/task/brief-panel";
import { Button } from "@/components/ui/button";
import type { ProductDetail, TaskDTO } from "@/lib/server/queries/product";

const short = (url: string) => {
  try {
    const u = new URL(url);
    const path = u.pathname.length > 1 ? u.pathname : "";
    return `${u.hostname.replace(/^www\./, "")}${path.length > 26 ? `${path.slice(0, 26)}…` : path}`;
  } catch {
    return url;
  }
};

/** What the maker (and the reviewer) needs to know, inside the task window: picture, brief, key links and resources. */
export function TaskContext({ product, task }: { product: ProductDetail; task: TaskDTO }) {
  const resources = [
    ...product.referenceLinks.map((url) => ({ url, from: "Product" })),
    ...product.imageResourceLinks.map((url) => ({ url, from: "Images" })),
    ...product.videoResourceLinks.map((url) => ({ url, from: "Videos" })),
    ...product.oldImageAssets.map((url) => ({ url, from: "Old images" })),
    ...product.oldVideoAssets.map((url) => ({ url, from: "Old videos" })),
  ];
  // "Different angle" / "Different size": show the approved work it is based on.
  const original = task.followUpOfId ? product.tasks.find((t) => t.id === task.followUpOfId)?.submissions[0] : undefined;

  return (
    <section aria-label="About this product" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="flex gap-3">
        {product.imageUrl ? (
          <a href={product.imageUrl} target="_blank" rel="noopener noreferrer" aria-label={`Open the picture of ${product.name}`} className="h-fit shrink-0 rounded-[10px]">
            <Thumbnail src={product.imageUrl} alt="" className="size-20" />
          </a>
        ) : null}
        <div className="grid min-w-0 content-center gap-2">
          <p className="text-body font-medium text-slate-900">
            {product.name} <span className="num text-meta font-normal text-slate-500">{product.ref}</span>
          </p>
          <div className="flex flex-wrap gap-1.5">
            {product.supplierUrl ? (
              <Button asChild size="sm" variant="outline">
                <a href={product.supplierUrl} target="_blank" rel="noopener noreferrer">
                  <FactoryIcon /> Supplier page <ExternalLinkIcon />
                </a>
              </Button>
            ) : null}
            {product.websiteUrl ? (
              <Button asChild size="sm" variant="outline">
                <a href={product.websiteUrl} target="_blank" rel="noopener noreferrer">
                  <GlobeIcon /> Our website <ExternalLinkIcon />
                </a>
              </Button>
            ) : null}
            {!product.supplierUrl && !product.websiteUrl ? <span className="text-meta font-normal text-slate-500">No supplier or website link yet</span> : null}
          </div>
        </div>
      </div>

      <BriefPanel brief={product.creativeBrief} updatedAt={product.creativeBriefUpdatedAt} />

      {original?.links.length ? (
        <div className="grid gap-2">
          <h3 className="text-meta text-slate-700">The approved original</h3>
          <ul className="grid gap-2">
            {original.links.map((l, i) => (
              <li key={l + i} className="min-w-0">
                <LinkCard url={l} index={original.links.length > 1 ? i + 1 : undefined} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {resources.length ? (
        <details className="group/res rounded-control border border-slate-200" open={resources.length <= 4}>
          <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-meta text-slate-800">
            <LibraryIcon className="size-3.5 text-slate-500" aria-hidden /> Resources <span className="num font-normal text-slate-500">{resources.length}</span>
          </summary>
          <ul className="grid gap-1 border-t border-slate-100 px-3 py-2">
            {resources.map((r) => (
              <li key={`${r.from}-${r.url}`} className="flex min-w-0 items-center gap-2">
                <a href={r.url} target="_blank" rel="noopener noreferrer" title={r.url} className="min-w-0 truncate text-body text-primary underline-offset-2 hover:underline">
                  {short(r.url)}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <span className="ml-auto shrink-0 text-[11px] text-slate-600">{r.from}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
