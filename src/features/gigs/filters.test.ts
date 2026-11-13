import { describe, expect, it } from "vitest";
import { activeGigFilterCount, parseGigParams, paiseToPriceBox, priceBoxToPaise, toGigSearch } from "./filters";

const parse = (qs: string) => parseGigParams(Object.fromEntries(new URLSearchParams(qs)));

describe("gig filters", () => {
  it("round-trips every filter", () => {
    const qs = "q=logo+design&category=design&minPrice=10000&maxPrice=99900&sort=price_asc";
    expect(toGigSearch(parse(qs)).toString()).toBe(qs);
  });

  it("defaults to relevance and leaves it out of the url", () => {
    expect(parse("").sort).toBe("relevance");
    expect(parse("sort=bogus").sort).toBe("relevance");
    expect(toGigSearch(parse("sort=newest")).toString()).toBe("sort=newest");
    expect(toGigSearch(parse("sort=bogus")).toString()).toBe("");
  });

  it("drops what the API would refuse instead of sending it", () => {
    expect(parse("minPrice=abc&maxPrice=1.5&category=Bad Slug&q=")).toEqual({ sort: "relevance" });
    // The API rejects a lowest price above the highest.
    expect(parse("minPrice=500&maxPrice=100")).toEqual({ sort: "relevance" });
  });

  it("takes the first of a repeated parameter and trims and caps q at 100 characters", () => {
    expect(parseGigParams({ q: ["one", "two"] }).q).toBe("one");
    expect(parse("q=%20%20hi%20%20").q).toBe("hi");
    expect(parse(`q=${"x".repeat(150)}`).q).toHaveLength(100);
  });

  it("counts filters but not the words or the sort", () => {
    expect(activeGigFilterCount(parse("q=a&sort=newest"))).toBe(0);
    expect(activeGigFilterCount(parse("category=design&minPrice=1&maxPrice=9"))).toBe(3);
  });

  it("turns price boxes (rupees) into paise strings and back, without numbers", () => {
    expect(priceBoxToPaise("499")).toBe("49900");
    expect(priceBoxToPaise("499.5")).toBe("49950");
    expect(priceBoxToPaise("  ")).toBeUndefined();
    expect(priceBoxToPaise("lots")).toBeNull();
    expect(paiseToPriceBox("49950")).toBe("499.50");
    expect(paiseToPriceBox(undefined)).toBe("");
  });
});
