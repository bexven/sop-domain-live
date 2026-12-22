import { describe, expect, it } from "vitest";
import { noAccessLabel, noAccessPath } from "./no-access";

describe("no access note", () => {
  it("names the page the person tried to open", () => {
    expect(noAccessPath("shipments")).toBe("/dashboard?denied=shipments");
    expect(noAccessLabel("shipments")).toBe("Shipments");
  });
  it("ignores anything else in the address", () => {
    for (const raw of ["toString", "<b>x</b>", "", undefined, ["shipments"]]) expect(noAccessLabel(raw)).toBeNull();
  });
});
