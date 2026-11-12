import { describe, expect, it } from "vitest";
import { endOfDayIst, percentToBps } from "./helpers";

describe("coupon helpers", () => {
  it("turns typed percentages into basis points without floating point", () => {
    expect(percentToBps("20")).toBe("2000");
    expect(percentToBps("12.5")).toBe("1250");
    expect(percentToBps("0.05")).toBe("5");
    expect(percentToBps("0")).toBeNull();
    expect(percentToBps("abc")).toBeNull();
    expect(percentToBps("12.555")).toBeNull();
  });

  it("ends a day at the last second in India", () => {
    expect(endOfDayIst("2026-12-31")).toBe("2026-12-31T18:29:59.000Z");
    expect(endOfDayIst("")).toBeNull();
  });
});
