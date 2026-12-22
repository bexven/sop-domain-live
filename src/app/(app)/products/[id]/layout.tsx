import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { canSeeProduct } from "@/lib/domain/permissions";
import { requireUser } from "@/lib/server/auth/current-user";
import { db } from "@/lib/server/db";
import { productScope } from "@/lib/server/services/brand-scope";

/**
 * A missing (or hidden) product answers a real 404. The page itself can't: its loading placeholder has already
 * started the response. Only checked when the address is opened directly, so moving around the app stays instant.
 */
export default async function ProductLayout({ children, params }: LayoutProps<"/products/[id]">) {
  if ((await headers()).get("sec-fetch-dest") === "document") {
    const [{ id }, user] = await Promise.all([params, requireUser()]);
    const p = await db.product.findFirst({ where: { AND: [productScope(user), { id }] }, select: { stage: true, stageBeforeKill: true } });
    if (!p || !canSeeProduct(user, p.stage, p.stageBeforeKill)) notFound();
  }
  return children;
}
