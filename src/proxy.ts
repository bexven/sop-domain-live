import { NextResponse, type NextRequest } from "next/server";
import { withNext } from "@/lib/domain/next-path";
import { SESSION_COOKIE, verifySession } from "@/lib/server/auth/session-token";

/**
 * First line of defence: only checks that a validly-signed session cookie is
 * present. The authoritative check (user active, sessionVersion, role) runs on
 * the server in every page loader and server action.
 */
// /api/assets checks access itself (profile photos are public for the login screen).
// /api/telegram (signed by Telegram) and /api/cron (scheduler; optional CRON_SECRET) check their own callers.
// The service worker and the app manifest must load without a session.
const PUBLIC_PATHS = ["/login", "/api/assets", "/api/telegram", "/api/cron", "/api/health", "/sw.js", "/manifest.webmanifest", "/icons"];

/** Request header with the page being opened (always overwritten here, never trusted from the browser). */
const PATH_HEADER = "x-sop-path";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const here = pathname + search;
  // "/" is the public front page (it only shows a Log in button).
  const isPublic = pathname === "/" || PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const secret = process.env.SESSION_SECRET;
  const session = secret ? await verifySession(request.cookies.get(SESSION_COOKIE)?.value, secret) : null;

  if (!session && !isPublic) {
    // Remember the page being opened (e.g. from an alert) so signing in continues there.
    return NextResponse.redirect(new URL(request.method === "GET" ? withNext("/login", here) : "/login", request.url));
  }
  // The server needs the address too: a revoked session passes this check and is sent to /login by `requireUser()`.
  const headers = new Headers(request.headers);
  headers.set(PATH_HEADER, here);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpg|jpeg|svg|webp|ico|txt)$).*)"],
};
