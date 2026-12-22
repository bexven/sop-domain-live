import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { withNext } from "@/lib/domain/next-path";
import { can, normalizePermissions, type Capability } from "@/lib/domain/permissions";
import { noAccessPath, type NoAccessArea } from "@/lib/domain/no-access";
import { db } from "../db";
import { readSession } from "./session";

export type CurrentUser = {
  id: string;
  name: string;
  /** Access role used for every permission check: ADMIN when the person is an Admin or has Admin access. */
  role: Role;
  /** Their job role (what they do: researcher, image designer, …). */
  jobRole: Role;
  adminAccess: boolean;
  /** The Master Admin manages the team. */
  isMaster: boolean;
  /** Ticked permissions (ignored for ADMIN access, which has everything). */
  permissions: string[];
  /** Restricted brands (e.g. Bexven) this person may see. */
  brandAccess: string[];
  avatarColor: string;
  avatarAssetId: string | null;
  mustChangePin: boolean;
};

/**
 * The signed-in user, or null. Verifies the cookie signature AND that the
 * user is still active with a matching sessionVersion (revocation).
 * Memoised per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSession();
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, role: true, permissions: true, brandAccess: true, removedAt: true, adminAccess: true, isMaster: true, avatarColor: true, avatarAssetId: true, mustChangePin: true, active: true, sessionVersion: true },
  });
  if (!user || !user.active || user.removedAt || user.sessionVersion !== session.version) return null;
  return {
    id: user.id,
    name: user.name,
    role: user.role === "ADMIN" || user.adminAccess || user.isMaster ? "ADMIN" : user.role,
    jobRole: user.role,
    adminAccess: user.adminAccess,
    isMaster: user.isMaster,
    permissions: normalizePermissions(user.permissions),
    brandAccess: user.brandAccess,
    avatarColor: user.avatarColor,
    avatarAssetId: user.avatarAssetId,
    mustChangePin: user.mustChangePin,
  };
});

/** The page being opened (set by `src/proxy.ts`). */
const openingPath = async () => (await headers()).get("x-sop-path");

/** For pages/layouts: redirect to /login (or /change-pin) when needed. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(withNext("/login", await openingPath()));
  if (user.mustChangePin) redirect(withNext("/change-pin", await openingPath()));
  return user;
}

/** For pages only the Master Admin may open (Team, Roles). */
export async function requireMaster(area: NoAccessArea = "team"): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isMaster) redirect(noAccessPath(area));
  return user;
}

const AREA_FOR: Partial<Record<Capability, NoAccessArea>> = {
  "overview.view": "overview",
  "shipments.view": "shipments",
  "adbudget.view": "ad-budget",
  "settings.manage": "settings",
};

/** For pages: require a capability, otherwise send the user Home with a "no access" note. */
export async function requireCapability(capability: Capability): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user, capability)) redirect(noAccessPath(AREA_FOR[capability]));
  return user;
}
