import "server-only";
import type { DaysOff } from "@/lib/domain/due";
import type { Tx } from "../db";

/** Weekly days off and holidays from Settings (automatic due dates skip them). */
export async function daysOff(tx: Tx): Promise<DaysOff> {
  const s = await tx.settings.findUnique({ where: { id: 1 }, select: { weeklyOffDays: true, holidays: true } });
  return { weekly: s?.weeklyOffDays ?? [], holidays: s?.holidays ?? [] };
}
