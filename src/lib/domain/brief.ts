import type { ProductStage, TaskStatus, TaskType } from "@/generated/prisma/enums";
import { laneOf } from "./labels";
import { isTerminalStage } from "./workflow";

/**
 * "Write the brief" (pure): a product needs its brief as soon as images or videos have to be made for it and nothing
 * is written yet. The media buyer sees it on Home at once and gets one reminder after a day.
 */
export const BRIEF_REMINDER_HOURS = 24;

type BriefTask = { type: TaskType; status: TaskStatus; createdAt: Date };
export type BriefProduct = { stage: ProductStage; creativeBrief: string | null; tasks: readonly BriefTask[] };

/** Since when the makers have been waiting for the brief, or null when none is needed. */
export function briefWaitingSince(p: BriefProduct): Date | null {
  if (p.creativeBrief?.trim() || isTerminalStage(p.stage)) return null;
  const open = p.tasks.filter((t) => laneOf(t.type) !== null && (t.status === "TODO" || t.status === "REVISION" || t.status === "LOCKED"));
  if (open.length === 0) return null;
  return new Date(Math.min(...open.map((t) => t.createdAt.getTime())));
}

/** One reminder per wait: a later batch without a brief can be reminded again. */
export function briefReminderDue(since: Date | null, remindedAt: Date | null, now: Date): boolean {
  if (!since || now.getTime() - since.getTime() < BRIEF_REMINDER_HOURS * 3_600_000) return false;
  return remindedAt === null || remindedAt.getTime() < since.getTime();
}
