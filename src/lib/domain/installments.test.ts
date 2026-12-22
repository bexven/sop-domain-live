import { describe, expect, it } from "vitest";
import { billEditError, billStatus, paymentError } from "./installments";

describe("paying a bill in parts", () => {
  it("is unpaid, part paid, then paid", () => {
    expect(billStatus("10500.00", [])).toEqual({ state: "unpaid", paidBdt: "0.00", dueBdt: "10500.00" });
    expect(billStatus("10500.00", [{ amountBdt: "5250" }])).toEqual({ state: "part", paidBdt: "5250.00", dueBdt: "5250.00" });
    expect(billStatus("10500.00", [{ amountBdt: "5250" }, { amountBdt: "5250.00" }]).state).toBe("paid");
  });
  it("takes any amounts, as many as needed", () => {
    const paid = [{ amountBdt: "3000" }, { amountBdt: "4500" }, { amountBdt: "1200" }];
    expect(billStatus("10500", paid)).toEqual({ state: "part", paidBdt: "8700.00", dueBdt: "1800.00" });
  });
  it("adds paisa exactly", () => {
    expect(billStatus("0.30", [{ amountBdt: "0.1" }, { amountBdt: "0.2" }]).state).toBe("paid");
  });
  it("refuses more than what's left", () => {
    expect(paymentError("1000", [{ amountBdt: "600" }], "400")).toBeNull();
    expect(paymentError("1000", [{ amountBdt: "600" }], "400.01")).toContain("৳400");
    expect(paymentError("1000", [{ amountBdt: "1000" }], "1")).toContain("already fully paid");
  });
  it("won't let a bill drop below what's paid", () => {
    expect(billEditError("600", [{ amountBdt: "600" }])).toBeNull();
    expect(billEditError("599", [{ amountBdt: "600" }])).toContain("Correct the payment first");
  });
});
