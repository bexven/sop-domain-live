/**
 * Where to go after signing in. Only paths inside this app are accepted, so a crafted link can never send
 * someone to another site (open redirect) or into a sign-in loop.
 */
const BASE = "https://app.invalid";
const NEVER = ["/login", "/change-pin", "/api"];

export function safeNextPath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 500 || !raw.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(raw, BASE); // also normalises "/\\evil.com", "//evil.com" and "/a/../login"
  } catch {
    return null;
  }
  if (url.origin !== BASE || url.pathname.startsWith("//")) return null;
  if (url.pathname === "/" || NEVER.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return null;
  url.searchParams.delete("_rsc"); // Next.js' own cache key on in-app navigations
  return url.pathname + url.search;
}

/** `/login` (or `/change-pin`) that remembers the page being opened. Home needs no reminder. */
export function withNext(path: "/login" | "/change-pin", raw: unknown): string {
  const next = safeNextPath(raw);
  return next && next !== "/dashboard" ? `${path}?next=${encodeURIComponent(next)}` : path;
}
