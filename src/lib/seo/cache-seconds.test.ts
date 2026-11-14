import { describe, expect, it } from "vitest";
import { parseSitemapCacheSeconds, sitemapCacheSeconds } from "./cache-seconds";

describe("sitemapCacheSeconds", () => {
  it("is an hour when unset, empty or not a whole number", () => {
    for (const raw of [undefined, "", "  ", "abc", "1.5", "-1"]) expect(sitemapCacheSeconds(raw, false)).toBe(3600);
  });

  it("takes any whole number outside production (the e2e site uses 0)", () => {
    expect(sitemapCacheSeconds("0", false)).toBe(0);
    expect(sitemapCacheSeconds("60", false)).toBe(60);
  });

  it("ignores anything under five minutes on the production deployment", () => {
    expect(sitemapCacheSeconds("0", true)).toBe(3600);
    expect(sitemapCacheSeconds("299", true)).toBe(3600);
    expect(sitemapCacheSeconds("300", true)).toBe(300);
    expect(sitemapCacheSeconds("7200", true)).toBe(7200);
  });

  it("parses strictly", () => {
    expect(parseSitemapCacheSeconds("12")).toBe(12);
    expect(parseSitemapCacheSeconds("12s")).toBeUndefined();
  });
});
