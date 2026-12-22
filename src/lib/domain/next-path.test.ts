import { describe, expect, it } from "vitest";
import { safeNextPath, withNext } from "./next-path";

describe("safeNextPath", () => {
  it("keeps pages inside the app, with their query", () => {
    expect(safeNextPath("/products/abc?task=1&ready=1")).toBe("/products/abc?task=1&ready=1");
    expect(safeNextPath("/shipments?_rsc=xyz")).toBe("/shipments");
  });
  it("refuses other sites", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/x/..//evil.com", "javascript:alert(1)", "evil", "", null, ["/a"]]) {
      expect(safeNextPath(bad)).toBeNull();
    }
  });
  it("never loops back into sign-in or opens an API address", () => {
    for (const bad of ["/", "/login", "/login?next=/a", "/change-pin", "/api/cron/morning", "/a/../login"]) expect(safeNextPath(bad)).toBeNull();
  });
});

describe("withNext", () => {
  it("adds the page only when it's useful", () => {
    expect(withNext("/login", "/products/a?task=1")).toBe("/login?next=%2Fproducts%2Fa%3Ftask%3D1");
    expect(withNext("/login", "/dashboard")).toBe("/login");
    expect(withNext("/change-pin", "//evil.com")).toBe("/change-pin");
  });
});
