"use client";

import { ExternalLinkIcon } from "lucide-react";
import { describeLink } from "@/components/common/link-card";

const MAX = 5;
const CHIP =
  "inline-flex h-6 max-w-full items-center gap-1 rounded-[6px] bg-accent px-2 text-meta text-accent-foreground outline-none hover:bg-indigo-100 focus-visible:ring-2 focus-visible:ring-ring";

/** The work sent for review, opened right from the row: look at it, then approve. */
export function SubmittedLinks({ links, label }: { links: string[]; label: string }) {
  if (!links.length) return null;
  return (
    <span className="relative z-10 mt-1 flex w-fit max-w-full flex-wrap items-center gap-1">
      {links.slice(0, MAX).map((url, i) => (
        <a key={url + i} href={url} target="_blank" rel="noopener noreferrer" className={CHIP} aria-label={`Open ${links.length > 1 ? `link ${i + 1} of ${links.length}` : describeLink(url).title}: ${label} (new tab)`}>
          {i === 0 ? <span className="truncate">Open {describeLink(url).title}</span> : <span className="num">{i + 1}</span>}
          <ExternalLinkIcon className="size-3 shrink-0" aria-hidden />
        </a>
      ))}
      {links.length > MAX ? <span className="num text-meta font-normal text-slate-500">+{links.length - MAX}</span> : null}
    </span>
  );
}
