import { describe, expect, it } from "vitest";
import { briefReminderDue, briefWaitingSince, type BriefProduct } from "./brief";

const at = (h: number) => new Date(Date.UTC(2026, 10, 1, h));
const product = (p: Partial<BriefProduct> = {}): BriefProduct => ({
  stage: "CREATIVE",
  creativeBrief: null,
  tasks: [
    { type: "WEBSITE_IMAGE", status: "TODO", createdAt: at(5) },
    { type: "VIDEO_MAIN", status: "TODO", createdAt: at(3) },
  ],
  ...p,
});

describe("briefWaitingSince", () => {
  it("counts from the oldest open creative task", () => expect(briefWaitingSince(product())).toEqual(at(3)));
  it("is null once written, closed or nothing is left to make", () => {
    expect(briefWaitingSince(product({ creativeBrief: "Angle" }))).toBeNull();
    expect(briefWaitingSince(product({ stage: "KILLED" }))).toBeNull();
    expect(briefWaitingSince(product({ tasks: [{ type: "WEBSITE_IMAGE", status: "APPROVED", createdAt: at(1) }] }))).toBeNull();
    expect(briefWaitingSince(product({ tasks: [{ type: "RESEARCH", status: "TODO", createdAt: at(1) }] }))).toBeNull();
  });
  it("treats a blank brief as not written", () => expect(briefWaitingSince(product({ creativeBrief: "  " }))).toEqual(at(3)));
});

describe("briefReminderDue", () => {
  it("fires once after a day", () => {
    expect(briefReminderDue(at(0), null, at(23))).toBe(false);
    expect(briefReminderDue(at(0), null, at(24))).toBe(true);
    expect(briefReminderDue(at(0), at(24), at(48))).toBe(false);
  });
  it("fires again for a later wait", () => expect(briefReminderDue(at(30), at(24), at(60))).toBe(true));
});
