import type { NotificationType } from "@/generated/prisma/enums";

/**
 * Alerts about the same thing on the same product read as one line: "3 tasks approved on Kids Water Bottle" (pure).
 * Mentions and comments stay on their own, because what was written matters.
 */
type Phrase = (n: number, product: string) => string;
const PHRASES: Partial<Record<NotificationType, Phrase>> = {
  TASK_ASSIGNED: (n, p) => `${n} new tasks on ${p}`,
  TASK_REASSIGNED: (n, p) => `${n} tasks passed to you on ${p}`,
  REVIEW_REQUESTED: (n, p) => `${n} tasks waiting for your review on ${p}`,
  TASK_APPROVED: (n, p) => `${n} tasks approved on ${p}`,
  REVISION_REQUESTED: (n, p) => `${n} tasks need changes on ${p}`,
  SENT_BACK: (n, p) => `${n} tasks sent back on ${p}`,
  TASK_UNASSIGNED: (n, p) => `${n} tasks need a person on ${p}`,
  DUE_REMINDER: (n, p) => `⏰ ${n} due reminders on ${p}`,
  BRIEF_UPDATED: (n, p) => `Creative brief updated ${n} times on ${p}`,
};

/** Alerts this far apart are separate news. */
export const GROUP_WINDOW_MS = 12 * 3_600_000;

type Groupable = { type: string; productId: string | null; link?: string | null; productName: string | null; createdAt: string | Date };
const time = (d: string | Date) => new Date(d).getTime();

/** The key alerts are grouped by, or null when this one always stands alone. */
export function groupKey(n: Pick<Groupable, "type" | "productId" | "link">): string | null {
  // A link of its own (a board task, "write the brief") must still open its own place.
  return n.productId && !n.link && PHRASES[n.type as NotificationType] ? `${n.type}|${n.productId}` : null;
}

export function groupMessage(type: string, count: number, productName: string): string {
  return PHRASES[type as NotificationType]?.(count, productName) ?? `${count} updates on ${productName}`;
}

/** Groups a newest-first list; each group sits where its newest alert was. `extraKey` splits further (e.g. read / unread). */
export function groupNotifications<T extends Groupable>(items: readonly T[], extraKey: (n: T) => string = () => ""): T[][] {
  const groups: T[][] = [];
  const open = new Map<string, T[]>();
  for (const n of items) {
    const base = n.productName ? groupKey(n) : null;
    if (!base) {
      groups.push([n]);
      continue;
    }
    const key = `${base}|${extraKey(n)}`;
    const g = open.get(key);
    if (g && time(g[0]!.createdAt) - time(n.createdAt) <= GROUP_WINDOW_MS) g.push(n);
    else {
      const fresh = [n];
      open.set(key, fresh);
      groups.push(fresh);
    }
  }
  return groups;
}
