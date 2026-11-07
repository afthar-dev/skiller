import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("returns apiUrl and siteUrl without trailing slashes", () => {
    expect(parseEnv({ NEXT_PUBLIC_API_URL: "http://a/", NEXT_PUBLIC_SITE_URL: "http://s" })).toEqual({
      apiUrl: "http://a",
      siteUrl: "http://s",
    });
  });

  it("throws naming NEXT_PUBLIC_API_URL when missing", () => {
    expect(() => parseEnv({ NEXT_PUBLIC_SITE_URL: "http://s" })).toThrow(/NEXT_PUBLIC_API_URL/);
  });

  it("throws naming NEXT_PUBLIC_SITE_URL when empty", () => {
    expect(() => parseEnv({ NEXT_PUBLIC_API_URL: "http://a", NEXT_PUBLIC_SITE_URL: "" })).toThrow(
      /NEXT_PUBLIC_SITE_URL/,
    );
  });

  it("exports env read from process.env", async () => {
    const { env } = await import("./env");
    expect(env.apiUrl).toBe("http://api.test");
    expect(env.siteUrl).toBe("http://site.test");
  });
});
