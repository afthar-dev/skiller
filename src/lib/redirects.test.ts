import { describe, expect, it } from "vitest";
import { legacyRedirects } from "./redirects";

describe("legacy redirects", () => {
  it("sends the old category path to /categories permanently", () => {
    expect(legacyRedirects).toContainEqual({ source: "/courses/category/:category", destination: "/categories/:category", permanent: true });
  });
});
