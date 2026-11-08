import { describe, expect, it } from "vitest";
import { parseCatalogParams, toCatalogSearch } from "./filters";

const parse = (qs: string) => parseCatalogParams(Object.fromEntries(new URLSearchParams(qs)));

describe("catalog filters", () => {
  it("round-trips a full query unchanged", () => {
    const qs = "q=design&price=paid&minPrice=10000&sort=newest";
    expect(toCatalogSearch(parse(qs)).toString()).toBe(qs);
  });
  it("round-trips every filter", () => {
    const qs = "q=a+b&category=web-dev&level=BEGINNER&language=hi&price=free&minPrice=1&maxPrice=99900&minRating=4&sort=rating";
    expect(toCatalogSearch(parse(qs)).toString()).toBe(qs);
  });
  it("defaults to relevance and leaves it out of the url", () => {
    expect(parse("").sort).toBe("relevance");
    expect(parse("sort=bogus").sort).toBe("relevance");
    expect(toCatalogSearch(parse("sort=bogus")).toString()).toBe("");
  });
  it("drops values the API would reject instead of sending them", () => {
    const q = parse("minPrice=abc&maxPrice=1.5&minRating=9&level=EXPERT&language=xx&price=cheap&category=Bad Slug&q=");
    expect(q).toEqual({ sort: "relevance" });
    expect(toCatalogSearch(q).toString()).toBe("");
  });
  it("takes the first of a repeated parameter and trims and caps q at 100 characters", () => {
    expect(parseCatalogParams({ q: ["one", "two"] }).q).toBe("one");
    expect(parse("q=%20%20hi%20%20").q).toBe("hi");
    expect(parse(`q=${"x".repeat(150)}`).q).toHaveLength(100);
  });
  it("lets a fixed category override the url", () => {
    expect(parseCatalogParams({ category: "other" }, { category: "design" }).category).toBe("design");
  });
});
