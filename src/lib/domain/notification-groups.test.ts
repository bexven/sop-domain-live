import { describe, expect, it } from "vitest";
import { groupMessage, groupNotifications } from "./notification-groups";

const n = (id: string, type: string, productId: string | null, hour: number, read = false) => ({ id, type, productId, productName: productId, read, createdAt: new Date(Date.UTC(2026, 10, 1, hour)) });
const ids = (g: { id: string }[][]) => g.map((x) => x.map((y) => y.id).join(""));

describe("groupNotifications", () => {
  it("joins the same news on the same product", () => {
    expect(ids(groupNotifications([n("a", "TASK_APPROVED", "p", 9), n("b", "TASK_APPROVED", "q", 8), n("c", "TASK_APPROVED", "p", 7)]))).toEqual(["ac", "b"]);
  });
  it("keeps mentions, other types and older news apart", () => {
    expect(ids(groupNotifications([n("a", "MENTIONED", "p", 9), n("b", "MENTIONED", "p", 8)]))).toEqual(["a", "b"]);
    expect(ids(groupNotifications([n("a", "TASK_APPROVED", "p", 9), n("b", "TASK_ASSIGNED", "p", 8)]))).toEqual(["a", "b"]);
    expect(ids(groupNotifications([n("a", "TASK_APPROVED", "p", 20), n("b", "TASK_APPROVED", "p", 2)]))).toEqual(["a", "b"]);
    expect(ids(groupNotifications([n("a", "TASK_APPROVED", null, 9), n("b", "TASK_APPROVED", null, 8)]))).toEqual(["a", "b"]);
  });
  it("can keep read and unread apart", () => {
    expect(ids(groupNotifications([n("a", "TASK_APPROVED", "p", 9), n("b", "TASK_APPROVED", "p", 8, true)], (x) => String(x.read)))).toEqual(["a", "b"]);
  });
});

describe("groupMessage", () => {
  it("reads as a sentence", () => expect(groupMessage("TASK_APPROVED", 3, "Kids Water Bottle")).toBe("3 tasks approved on Kids Water Bottle"));
});
