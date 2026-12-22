/**
 * Due dates and Dhaka-day buckets (pure). Bangladesh is UTC+6 all year (no
 * DST), so a fixed offset is exact.
 */

const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DueBucket = "overdue" | "today" | "upcoming";

/** Days nobody works: weekly days off (0 = Sunday … 5 = Friday) and holidays (Dhaka dates, YYYY-MM-DD). */
export type DaysOff = { weekly: readonly number[]; holidays: readonly string[] };

export function isDayOff(date: Date, off: DaysOff): boolean {
  const local = new Date(date.getTime() + DHAKA_OFFSET_MS);
  return off.weekly.includes(local.getUTCDay()) || off.holidays.includes(local.toISOString().slice(0, 10));
}

/**
 * Due date = start + the task type's hours, not counting days off: a task given on Thursday afternoon with 24 hours is
 * due on Saturday afternoon when Friday is off. Working days count in full (no office hours).
 */
export function dueAtFrom(start: Date, slaHours: number | null | undefined, off: DaysOff = { weekly: [], holidays: [] }): Date | null {
  if (!slaHours || slaHours <= 0) return null;
  let left = slaHours * 60 * 60 * 1000;
  let at = start;
  // Two years of days is far beyond any limit; it only guards against "every day is off".
  for (let i = 0; i < 730; i++) {
    const nextDay = new Date(startOfDhakaDay(at).getTime() + DAY_MS);
    if (!isDayOff(at, off)) {
      const today = nextDay.getTime() - at.getTime();
      if (left < today) return new Date(at.getTime() + left);
      left -= today;
    }
    at = nextDay;
  }
  return new Date(start.getTime() + slaHours * 60 * 60 * 1000);
}

/** Days since epoch for the calendar day in Dhaka. */
export function dhakaDayNumber(date: Date): number {
  return Math.floor((date.getTime() + DHAKA_OFFSET_MS) / DAY_MS);
}

/** Late = its due day (Dhaka) has passed; today = due any time today, even if the hour has passed; otherwise upcoming. */
export function dueBucket(dueAt: Date | null, now: Date): DueBucket | null {
  if (!dueAt) return null;
  const days = daysLate(dueAt, now);
  return days > 0 ? "overdue" : days === 0 ? "today" : "upcoming";
}

/** Whole Dhaka days since the due day: 0 = due today, 1 = due yesterday, negative = still to come. */
export function daysLate(dueAt: Date, now: Date): number {
  return dhakaDayNumber(now) - dhakaDayNumber(dueAt);
}

/** From this many days on, late work is "very late" and listed on its own at the top of Home. */
export const VERY_LATE_DAYS = 3;

/** Start of the given Dhaka calendar day, as a UTC instant. */
export function startOfDhakaDay(date: Date): Date {
  return new Date(dhakaDayNumber(date) * DAY_MS - DHAKA_OFFSET_MS);
}

/** A due pill label such as "2 days late", "Due 5:00 pm", "Was due 9:00 am", "Due tomorrow 6:00 pm", "Due 12 Nov". */
export function dueLabel(dueAt: Date, now: Date): string {
  const late = daysLate(dueAt, now);
  if (late > 0) return `${late} day${late === 1 ? "" : "s"} late`;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(dueAt);
  if (late === 0) return dueAt.getTime() < now.getTime() ? `Was due ${time}` : `Due ${time}`;
  if (late === -1) return `Due tomorrow ${time}`;
  return `Due ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short" }).format(dueAt)}`;
}
