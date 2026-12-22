"use client";

import { useEffect, useState } from "react";
import { CopyIcon, ExternalLinkIcon } from "lucide-react";
import { similarProductsAction, type SimilarProduct } from "@/lib/server/actions/product";

/** "This may already be in the tool": checks the name and supplier link while they are typed. Only a warning. */
export function SimilarProducts({ name, supplierUrl = "", excludeId }: { name: string; supplierUrl?: string; excludeId?: string }) {
  const key = `${name.trim()}|${supplierUrl.trim()}`;
  const [found, setFound] = useState<{ key: string; items: SimilarProduct[] }>({ key: "", items: [] });
  const worth = name.trim().length >= 3 || supplierUrl.trim().length > 10;

  useEffect(() => {
    if (!worth) return;
    let stale = false;
    const t = setTimeout(async () => {
      const [n, url] = [name.trim(), supplierUrl.trim()];
      const r = await similarProductsAction({ name: n, supplierUrl: url, excludeId }).catch(() => null);
      if (!stale && r?.ok) setFound({ key: `${n}|${url}`, items: r.data ?? [] });
    }, 500);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [name, supplierUrl, excludeId, worth]);

  const items = worth && found.key === key ? found.items : [];
  return (
    <div role="status" className={items.length ? "grid gap-2 rounded-control border border-amber-200 bg-amber-50 p-3" : "sr-only"}>
      {items.length ? (
        <>
          <p className="flex items-center gap-2 text-body font-medium text-amber-900">
            <CopyIcon className="size-4 shrink-0" aria-hidden />
            {items.length === 1 ? "This product may already be in the tool" : "These products may be the same"}
          </p>
          <ul className="grid gap-1">
            {items.map((p) => (
              <li key={p.id}>
                <a
                  href={`/products/${p.id}`}
                  target="_blank"
                  rel="noopener"
                  className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[6px] bg-white px-2.5 py-1.5 text-body text-slate-900 ring-1 ring-amber-200 ring-inset hover:bg-amber-50"
                >
                  <span className="font-medium">{p.name}</span>
                  <span className="text-meta font-normal text-slate-600">
                    <span className="num">{p.ref}</span> · {p.stage} · {p.reason === "link" ? "same supplier link" : "similar name"}
                  </span>
                  <ExternalLinkIcon className="ml-auto size-3.5 text-slate-500" aria-hidden />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
