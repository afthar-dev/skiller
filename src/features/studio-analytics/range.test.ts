import { describe, expect, it } from "vitest";
import { PRESETS, istToday, presetRange, validRange } from "./range";

describe("analytics range", () => {
  it("takes today in India, not in UTC", () => {
    // 19:00 UTC on 11 Nov is 00:30 IST on 12 Nov.
    expect(istToday(new Date("2026-11-11T19:00:00Z"))).toBe("2026-11-12");
    expect(istToday(new Date("2026-11-11T17:00:00Z"))).toBe("2026-11-11");
  });

  it("builds inclusive presets that end today", () => {
    const now = new Date("2026-11-12T06:00:00Z");
    expect(PRESETS.map((p) => p.days)).toEqual([7, 30, 90]);
    expect(presetRange(7, now)).toEqual({ from: "2026-11-06", to: "2026-11-12" });
    expect(presetRange(30, now)).toEqual({ from: "2026-10-14", to: "2026-11-12" });
  });

  it("accepts a custom range only when it is ordered and at most 366 days", () => {
    expect(validRange({ from: "2026-01-01", to: "2026-01-31" })).toBeNull();
    expect(validRange({ from: "2026-02-01", to: "2026-01-31" })).toMatch(/before/i);
    expect(validRange({ from: "2025-01-01", to: "2026-01-31" })).toMatch(/366/);
    expect(validRange({ from: "", to: "2026-01-31" })).toMatch(/both/i);
  });
});
