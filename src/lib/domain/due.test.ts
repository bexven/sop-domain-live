import { describe, expect, it } from "vitest";
import { daysLate, dueAtFrom, dueBucket, dueLabel, isDayOff, startOfDhakaDay } from "./due";

describe("dueAtFrom", () => {
  it("adds SLA hours", () => {
    expect(dueAtFrom(new Date("2026-11-01T00:00:00Z"), 24)?.toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(dueAtFrom(new Date(), null)).toBeNull();
    expect(dueAtFrom(new Date(), 0)).toBeNull();
  });
});

describe("dueAtFrom with days off", () => {
  const friday = { weekly: [5], holidays: [] };
  // Dhaka = UTC+6. 5 Nov 2026 is a Thursday.
  const thu3pm = new Date("2026-11-05T09:00:00Z");
  it("skips Friday", () => {
    expect(dueAtFrom(thu3pm, 24, friday)?.toISOString()).toBe("2026-11-07T09:00:00.000Z"); // Saturday 3 pm
    expect(dueAtFrom(thu3pm, 48, friday)?.toISOString()).toBe("2026-11-08T09:00:00.000Z"); // Sunday 3 pm
  });
  it("doesn't change when it ends before the day off", () => {
    expect(dueAtFrom(thu3pm, 8, friday)?.toISOString()).toBe("2026-11-05T17:00:00.000Z");
  });
  it("starts counting after the day off when given on one", () => {
    // Friday 10 am + 10 h → Saturday 10 am
    expect(dueAtFrom(new Date("2026-11-06T04:00:00Z"), 10, friday)?.toISOString()).toBe("2026-11-07T04:00:00.000Z"); // Saturday 10 am
  });
  it("skips holidays and never lands on a day off", () => {
    const off = { weekly: [5], holidays: ["2026-11-07"] };
    expect(dueAtFrom(thu3pm, 24, off)?.toISOString()).toBe("2026-11-08T09:00:00.000Z");
    // Exactly the end of Thursday → the start of Saturday, not Friday midnight.
    const at = dueAtFrom(thu3pm, 9, friday)!;
    expect(isDayOff(at, friday)).toBe(false);
  });
  it("still gives a date when every day is off", () => {
    expect(dueAtFrom(thu3pm, 24, { weekly: [0, 1, 2, 3, 4, 5, 6], holidays: [] })?.toISOString()).toBe("2026-11-06T09:00:00.000Z");
  });
});

describe("dueBucket (Asia/Dhaka)", () => {
  // 1 Nov 2026 10:00 Dhaka = 04:00 UTC
  const now = new Date("2026-11-01T04:00:00Z");
  it("late only from the next day", () => {
    expect(dueBucket(new Date("2026-11-01T03:59:00Z"), now)).toBe("today");
    expect(dueBucket(new Date("2026-10-31T17:59:00Z"), now)).toBe("overdue");
    expect(daysLate(new Date("2026-10-31T17:59:00Z"), now)).toBe(1);
  });
  it("today when later the same Dhaka day", () => {
    // 23:59 Dhaka on 1 Nov = 17:59 UTC
    expect(dueBucket(new Date("2026-11-01T17:59:00Z"), now)).toBe("today");
  });
  it("upcoming from Dhaka midnight", () => {
    // 00:00 Dhaka on 2 Nov = 18:00 UTC 1 Nov — still 1 Nov in UTC, but tomorrow in Dhaka
    expect(dueBucket(new Date("2026-11-01T18:00:00Z"), now)).toBe("upcoming");
  });
  it("null without a due date", () => expect(dueBucket(null, now)).toBeNull());
});

describe("startOfDhakaDay", () => {
  it("is 18:00 UTC the previous day", () => {
    expect(startOfDhakaDay(new Date("2026-11-01T04:00:00Z")).toISOString()).toBe("2026-10-31T18:00:00.000Z");
  });
});

describe("dueLabel", () => {
  const now = new Date("2026-11-01T04:00:00Z");
  it("labels late work in days", () => {
    expect(dueLabel(new Date("2026-11-01T03:30:00Z"), now)).toMatch(/^Was due 9:30\s?am$/i);
    expect(dueLabel(new Date("2026-10-31T16:00:00Z"), now)).toBe("1 day late");
    expect(dueLabel(new Date("2026-10-29T04:00:00Z"), now)).toBe("3 days late");
  });
  it("labels today and tomorrow in Dhaka time", () => {
    expect(dueLabel(new Date("2026-11-01T11:00:00Z"), now)).toMatch(/^Due 5:00\s?pm$/i);
    expect(dueLabel(new Date("2026-11-02T03:00:00Z"), now)).toMatch(/^Due tomorrow 9:00\s?am$/i);
    expect(dueLabel(new Date("2026-11-12T03:00:00Z"), now)).toBe("Due 12 Nov");
  });
});
