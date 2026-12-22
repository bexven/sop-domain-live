import { describe, expect, it } from "vitest";
import { deleteShipmentQuestion, flagDay, lateAlertDue, matchesFilter, reorderDraft, shipmentFromOrder, shipmentState, shipmentTotals, shippingStatus, syncFromOrder } from "./shipments";

const base = { arrived: false, estimatedDeliveryOn: null as string | null, shipping: shippingStatus(null, [], false) };

describe("shipment state", () => {
  it("is ordered, then on the way, late after the ETA, arrived once ticked", () => {
    expect(shipmentState(base, "2026-11-08")).toBe("ordered");
    expect(shipmentState({ ...base, estimatedDeliveryOn: "2026-11-20" }, "2026-11-08")).toBe("in_transit");
    expect(shipmentState({ ...base, estimatedDeliveryOn: "2026-11-07" }, "2026-11-08")).toBe("late");
    expect(shipmentState({ ...base, estimatedDeliveryOn: "2026-11-07", arrived: true }, "2026-11-08")).toBe("arrived");
  });
});

describe("filters and totals", () => {
  const list = [
    { ...base, shipping: shippingStatus("12000.50", [{ amountBdt: "2000.50" }], false) },
    { ...base, arrived: true, shipping: shippingStatus("5000", [{ amountBdt: "5000" }], true) },
    { ...base, estimatedDeliveryOn: "2026-11-01", shipping: shippingStatus("3000", [], false) },
    { ...base, arrived: true },
  ];
  it("filters incoming, unpaid and arrived", () => {
    expect(list.filter((s) => matchesFilter(s, "incoming"))).toHaveLength(2);
    expect(list.filter((s) => matchesFilter(s, "unpaid"))).toHaveLength(3);
    expect(list.filter((s) => matchesFilter(s, "arrived"))).toHaveLength(2);
  });
  it("adds up what is due (after part payments), paid and late", () => {
    expect(shipmentTotals(list, "2026-11-08")).toEqual({
      total: 4,
      incoming: 2,
      late: 1,
      arrived: 2,
      unpaid: 3,
      unpaidCostBdt: "13000.00",
      paid: 1,
      paidCostBdt: "7000.50",
    });
  });
});

describe("paid / arrived days", () => {
  it("uses the typed day, then the earlier one, then today; clears when unticked", () => {
    expect(flagDay(true, "2026-11-01", "2026-10-30", "2026-11-08")).toBe("2026-11-01");
    expect(flagDay(true, null, "2026-10-30", "2026-11-08")).toBe("2026-10-30");
    expect(flagDay(true, null, null, "2026-11-08")).toBe("2026-11-08");
    expect(flagDay(false, "2026-11-01", "2026-10-30", "2026-11-08")).toBeNull();
  });
});

describe("reorder", () => {
  it("copies product, vendor, quantity and weight with fresh dates", () => {
    expect(reorderDraft({ productId: "p", vendorId: "v", quantity: 500, totalWeightKg: "75.5" }, "2026-11-08")).toEqual({
      productId: "p",
      vendorId: "v",
      quantity: 500,
      totalWeightKg: "75.5",
      orderedOn: "2026-11-08",
      estimatedDeliveryOn: null,
      shippingCostBdt: null,
      arrived: false,
    });
  });
});

describe("deleting a shipment", () => {
  it("says the product order stays", () => {
    expect(deleteShipmentQuestion({ number: 4, product: { name: "Lamp" }, productOrder: null })).toBe("Delete shipment S-4 (Lamp)? This can't be undone.");
    expect(deleteShipmentQuestion({ number: 4, product: { name: "Lamp" }, productOrder: { number: 1, name: "Eid stock" } })).toContain("“Eid stock” stays on the product page");
  });
});

describe("an order and its shipment", () => {
  const order = { name: "Eid stock", quantity: 200, weightKg: "0.15", shippingCostBdt: "120", orderedOn: "2026-12-15" };
  const before = shipmentFromOrder(order);
  const current = { ...before, totalWeightKg: "30.000", shippingCostBdt: "24000.00" };
  it("fills in totals", () => {
    expect(before).toEqual({ quantity: 200, totalWeightKg: "30", shippingCostBdt: "24000", orderedOn: "2026-12-15", note: "From order “Eid stock”" });
  });
  it("follows an edited order", () => {
    const after = shipmentFromOrder({ ...order, quantity: 300 });
    expect(syncFromOrder(current, before, after, "0")).toEqual({ changes: { quantity: 300, totalWeightKg: "45", shippingCostBdt: "36000" }, kept: [] });
  });
  it("leaves what was changed by hand", () => {
    const after = shipmentFromOrder({ ...order, quantity: 300 });
    expect(syncFromOrder({ ...current, shippingCostBdt: "22500" }, before, after, "0")).toEqual({ changes: { quantity: 300, totalWeightKg: "45" }, kept: ["shipping cost"] });
  });
  it("never drops the cost below what's paid, and does nothing when nothing changed", () => {
    const after = shipmentFromOrder({ ...order, quantity: 100 });
    expect(syncFromOrder(current, before, after, "20000").kept).toEqual(["shipping cost"]);
    expect(syncFromOrder({ ...current, quantity: 5 }, before, before, "0")).toEqual({ changes: {}, kept: [] });
  });
});

describe("late alert", () => {
  const s = { arrived: false, estimatedDeliveryOn: "2026-12-20", lateNotifiedAt: null };
  it("goes out once, from 10:00 Dhaka the day after", () => {
    expect(lateAlertDue(s, new Date("2026-12-21T03:59:00Z"))).toBe(false);
    expect(lateAlertDue(s, new Date("2026-12-21T04:00:00Z"))).toBe(true);
    expect(lateAlertDue({ ...s, lateNotifiedAt: new Date() }, new Date("2026-12-22T04:00:00Z"))).toBe(false);
    expect(lateAlertDue({ ...s, arrived: true }, new Date("2026-12-22T04:00:00Z"))).toBe(false);
  });
});
