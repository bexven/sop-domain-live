import { describe, expect, it } from "vitest";
import { searchScore } from "./search";

describe("searchScore", () => {
  it("doesn't match scattered letters", () => {
    expect(searchScore("task Website product images Inline Test Fan Shakil", "bottle")).toBe(0);
  });
  it("ranks whole words over word starts over the middle of a word", () => {
    const whole = searchScore("PRD-0005 Kids Water Bottle", "bottle");
    const start = searchScore("Bottles and cups", "bottle");
    const middle = searchScore("Megabottle", "bottle");
    expect(whole).toBeGreaterThan(start);
    expect(start).toBeGreaterThan(middle);
    expect(middle).toBeGreaterThan(0);
  });
  it("needs every typed word, in any order", () => {
    expect(searchScore("Kids Water Bottle", "bottle kids")).toBe(1);
    expect(searchScore("Kids Water Bottle", "bottle lamp")).toBe(0);
  });
  it("finds product numbers and Bangla names", () => {
    expect(searchScore("PRD-0005 Lamp", "prd-0005")).toBe(1);
    expect(searchScore("PRD-0005 Lamp", "0005")).toBe(1);
    expect(searchScore("পানির বোতল", "বোতল")).toBe(1);
  });
  it("shows everything for an empty search", () => {
    expect(searchScore("anything", "  ")).toBe(1);
  });
});
