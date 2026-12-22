import "server-only";
import type { NotificationType } from "@/generated/prisma/enums";
import { can } from "@/lib/domain/permissions";
import type { Tx } from "../db";
import { notify } from "./events";

/**
 * Tells the product's media buyer and every Admin (plus Supply Chain when asked) about an order or shipment.
 * With `toShipments`, people who can see Shipments land there; the others on the product's Orders tab.
 */
export async function notifySupply(
  tx: Tx,
  actorId: string,
  p: { id: string; mediaBuyerId: string | null },
  message: string,
  { supplyChain = false, toShipments = false, type = "FEEDBACK" }: { supplyChain?: boolean; toShipments?: boolean; type?: NotificationType } = {},
) {
  const people = await tx.user.findMany({
    where: {
      active: true,
      removedAt: null,
      OR: [{ role: "ADMIN" }, { adminAccess: true }, { isMaster: true }, ...(p.mediaBuyerId ? [{ id: p.mediaBuyerId }] : []), ...(supplyChain ? [{ role: "SUPPLY_CHAIN" as const }] : [])],
    },
    select: { id: true, role: true, adminAccess: true, isMaster: true, permissions: true },
  });
  await notify(
    tx,
    actorId,
    people.map((u) => ({
      userId: u.id,
      type,
      productId: p.id,
      message,
      link: !toShipments
        ? null
        : can({ role: u.adminAccess || u.isMaster ? "ADMIN" : u.role, permissions: u.permissions }, "shipments.view")
          ? "/shipments"
          : `/products/${p.id}?phase=orders`,
    })),
  );
}
