import { describe, expect, it } from "vitest";
import { bpsToPercent, endOfDayIst, percentToBps } from "./helpers";

describe("coupon helpers", () => {
  it("turns typed percentages into basis points without floating point", () => {
    expect(percentToBps("20")).toBe("2000");
    expect(percentToBps("12.5")).toBe("1250");
    expect(percentToBps("0.05")).toBe("5");
    expect(percentToBps("0")).toBeNull();
    expect(percentToBps("abc")).toBeNull();
    expect(percentToBps("12.555")).toBeNull();
  });

  it("shows basis points as a percentage", () => {
    expect(bpsToPercent("2000")).toBe("20");
    expect(bpsToPercent("1250")).toBe("12.5");
    expect(bpsToPercent("5")).toBe("0.05");
  });

  it("ends a day at the last second in India", () => {
    expect(endOfDayIst("2026-12-31")).toBe("2026-12-31T18:29:59.000Z");
    expect(endOfDayIst("")).toBeNull();
  });
});
