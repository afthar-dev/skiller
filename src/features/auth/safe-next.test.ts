import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-origin paths", () => {
    expect(safeNext("/learning?x=1")).toBe("/learning?x=1");
  });
  it("falls back to /home for anything else", () => {
    expect(safeNext("https://evil.example")).toBe("/home");
    expect(safeNext("//evil.example")).toBe("/home");
    expect(safeNext("/\\evil.example")).toBe("/home");
    expect(safeNext("/a\\b")).toBe("/home");
    expect(safeNext("javascript:alert(1)")).toBe("/home");
    expect(safeNext("learning")).toBe("/home");
    expect(safeNext("")).toBe("/home");
    expect(safeNext(null)).toBe("/home");
  });
});
