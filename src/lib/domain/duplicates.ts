/**
 * Duplicate products (pure): the same supplier page, or a name that says the same thing. Only a warning — the person
 * decides whether it really is the same product.
 */
export type DuplicateReason = "link" | "name";

const words = (s: string) =>
  [...new Set(s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean))].map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));

/** Same words in any order, or the shorter name (2+ words) fully inside the longer one, or most words shared. */
export function similarNames(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (!x.length || !y.length) return false;
  const shared = x.filter((w) => y.includes(w)).length;
  const short = Math.min(x.length, y.length);
  if (shared === x.length && shared === y.length) return true;
  if (short >= 2 && shared === short) return true;
  return shared >= 2 && shared / (x.length + y.length - shared) >= 0.6;
}

/** What identifies a supplier page: the product number in the address when there is one, else host + path. Tracking parameters are ignored. */
export function supplierKey(url: string | null | undefined): string | null {
  if (!url) return null;
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const site = u.hostname.toLowerCase().replace(/^www\./, "").split(".").slice(-2).join(".");
  const path = decodeURIComponentSafe(u.pathname).replace(/\/+$/, "").toLowerCase();
  const id = path.match(/(\d{8,})(?:\.html?)?$/)?.[1] ?? [u.searchParams.get("offerId"), u.searchParams.get("id")].find((v) => v && /^\d{6,}$/.test(v));
  if (id) return `${site}#${id}`;
  // Only a home page: says nothing about the product.
  if (!path) return null;
  return `${u.hostname.toLowerCase().replace(/^www\./, "")}${path}`;
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function duplicateReason(a: { name: string; supplierUrl?: string | null }, b: { name: string; supplierUrl?: string | null }): DuplicateReason | null {
  const key = supplierKey(a.supplierUrl);
  if (key && key === supplierKey(b.supplierUrl)) return "link";
  return similarNames(a.name, b.name) ? "name" : null;
}
