import { describe, expect, it } from "vitest";
import { duplicateReason, similarNames, supplierKey } from "./duplicates";

describe("similarNames", () => {
  it("matches the same name in another order, case or plural", () => {
    expect(similarNames("Kids Water Bottle", "water bottle KIDS")).toBe(true);
    expect(similarNames("LED desk lamps", "Led Desk Lamp")).toBe(true);
  });
  it("matches a short name inside a longer one", () => expect(similarNames("Water Bottle", "Kids Water Bottle 500ml")).toBe(true));
  it("doesn't match on one shared word", () => {
    expect(similarNames("Table fan", "Neck fan")).toBe(false);
    expect(similarNames("Lamp", "Foldable desk lamp")).toBe(false);
    expect(similarNames("", "Lamp")).toBe(false);
  });
});

describe("supplierKey", () => {
  it("ignores tracking and the mobile address", () => {
    expect(supplierKey("https://detail.1688.com/offer/612345678901.html?spm=a26")).toBe("1688.com#612345678901");
    expect(supplierKey("https://m.1688.com/offer/612345678901.html")).toBe("1688.com#612345678901");
    expect(supplierKey("https://item.taobao.com/item.htm?id=612345678901&x=1")).toBe("taobao.com#612345678901");
  });
  it("uses the page address otherwise", () => {
    expect(supplierKey("https://www.shop.com/lamp/?utm=1")).toBe("shop.com/lamp");
    expect(supplierKey("https://shop.com/")).toBeNull();
    expect(supplierKey("not a link")).toBeNull();
  });
});

describe("duplicateReason", () => {
  it("prefers the link", () => {
    const url = "https://detail.1688.com/offer/612345678901.html";
    expect(duplicateReason({ name: "A b", supplierUrl: url }, { name: "Other thing", supplierUrl: url })).toBe("link");
    expect(duplicateReason({ name: "Neck fan" }, { name: "neck fan" })).toBe("name");
    expect(duplicateReason({ name: "Neck fan" }, { name: "Lunch box" })).toBeNull();
  });
});
