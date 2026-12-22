import { describe, expect, it } from "vitest";
import { billEditError, billStatus, costBreakdown, diffFacts, fundBill, fundFacts, fundHistory, halfOf, monthOf, paymentError, providerBalance, shiftMonth, sumBy } from "./ad-budget";

describe("ad fund bill", () => {
  it("adds BDT credits, the fee and USD credits at the fund's rate", () => {
    // ৳10,000 + ৳500 fee + $100 × 128 = ৳23,300
    const bill = fundBill({ credits: [{ amount: "10000", currency: "BDT" }, { amount: "100", currency: "USD" }], feeBdt: "500", usdRate: "128" });
    expect(bill).toBe("23300.00");
  });
  it("works with BDT only and no fee", () => {
    expect(fundBill({ credits: [{ amount: "10000", currency: "BDT" }], feeBdt: null, usdRate: null })).toBe("10000.00");
  });
  it("values USD at 0 until a rate is entered", () => {
    expect(fundBill({ credits: [{ amount: "100", currency: "USD" }], feeBdt: "0", usdRate: null })).toBe("0.00");
  });
});

describe("paying a bill in parts", () => {
  it("is unpaid, part paid, then paid", () => {
    expect(billStatus("10500.00", [])).toEqual({ state: "unpaid", paidBdt: "0.00", dueBdt: "10500.00" });
    expect(billStatus("10500.00", [{ amountBdt: "5250" }])).toEqual({ state: "part", paidBdt: "5250.00", dueBdt: "5250.00" });
    expect(billStatus("10500.00", [{ amountBdt: "5250" }, { amountBdt: "5250.00" }]).state).toBe("paid");
  });
  it("adds paisa exactly", () => {
    expect(billStatus("0.30", [{ amountBdt: "0.1" }, { amountBdt: "0.2" }]).state).toBe("paid");
    expect(halfOf("10500.01")).toBe("5250.01");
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

describe("change log", () => {
  const base = { provider: "FundPro", receivedOn: "2026-11-02", credits: [{ accountName: "Timtom USD", currency: "USD", amount: "500" }], feeBdt: "0", usdRate: "124", billBdt: "62000.00", reference: null, note: null };
  it("keeps only what changed, readable", () => {
    expect(diffFacts(fundFacts(base), fundFacts({ ...base, usdRate: "125", billBdt: "62500.00" }))).toEqual([
      { label: "USD rate", from: "৳124", to: "৳125" },
      { label: "Bill", from: "৳62,000", to: "৳62,500" },
    ]);
  });
  it("is empty when nothing changed (120 = 120.00)", () => {
    expect(diffFacts(fundFacts(base), fundFacts({ ...base, usdRate: "124.0000", credits: [{ ...base.credits[0]!, amount: "500.00" }] }))).toEqual([]);
  });
  it("keeps every detail of a deleted record", () => {
    expect(diffFacts(fundFacts(base), {}).map((c) => c.label)).toEqual(["Provider", "Received on", "Accounts", "USD rate", "Bill"]);
  });
});

describe("provider balance", () => {
  it("is what's left on every bill", () => {
    expect(providerBalance([{ billBdt: "10500", paidBdt: "5250" }, { billBdt: "20000", paidBdt: "20000" }, { billBdt: "500.50", paidBdt: "0" }])).toEqual({
      owedBdt: "5750.50",
      paidBdt: "25250.00",
      unpaidCount: 2,
      settled: false,
    });
    expect(providerBalance([{ billBdt: "100", paidBdt: "100" }]).settled).toBe(true);
  });
});

describe("months", () => {
  it("groups by month and moves between months", () => {
    expect(sumBy([{ d: "2026-10-31", a: "1" }, { d: "2026-11-02", a: "2.5" }], (r) => monthOf(r.d), (r) => r.a)).toEqual({ "2026-10": "1.00", "2026-11": "2.50" });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});

describe("cost breakdown and history", () => {
  const funds = [
    {
      id: "f1",
      number: 1,
      provider: "FundPro",
      receivedOn: "2026-11-02",
      feeBdt: "500",
      payments: [
        { id: "p1", amountBdt: "36250.00", paidOn: "2026-11-05", reference: null },
        { id: "p2", amountBdt: "36250.00", paidOn: "2026-11-20", reference: "TX2" },
      ],
      billBdt: "72500.00",
      reference: "TX1",
      credits: [
        { id: "c1", accountName: "Timtom BDT", currency: "BDT", amount: "10000", billBdt: "10000.00", rate: "1" },
        { id: "c2", accountName: "Timtom USD", currency: "USD", amount: "500", billBdt: "62000.00", rate: "124" },
      ],
    },
    { id: "f2", number: 2, provider: "FundPro", receivedOn: "2026-11-06", feeBdt: "0", payments: [], billBdt: "100.00", reference: null, credits: [{ id: "c3", accountName: "Timtom USD", currency: "USD", amount: "1", billBdt: "100.00", rate: "100" }] },
  ];
  it("counts USD at its rate in the month's cost", () => {
    expect(costBreakdown(funds)).toEqual({ bdtBdt: "10000.00", foreignBdt: "62100.00", foreignByCurrency: { USD: "501.00" }, foreignBdtByCurrency: { USD: "62100.00" }, feeBdt: "500.00", totalBdt: "72600.00" });
  });
  it("lists credits, fees and payments newest first", () => {
    expect(fundHistory(funds).map((e) => `${e.date} ${e.kind}`)).toEqual(["2026-11-20 paid", "2026-11-06 credit", "2026-11-05 paid", "2026-11-02 fee", "2026-11-02 credit", "2026-11-02 credit"]);
  });
  it("marks part payments and falls back to the fund's reference", () => {
    const paid = fundHistory(funds).filter((e) => e.kind === "paid");
    expect(paid.map((e) => [e.part, e.reference])).toEqual([[true, "TX2"], [true, "TX1"]]);
  });
});
