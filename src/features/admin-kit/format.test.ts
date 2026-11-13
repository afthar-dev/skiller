import { describe, expect, it } from "vitest";
import { formatDateTime, istToIso } from "./format";

describe("istToIso", () => {
  it("reads a datetime-local value as IST whatever the browser's zone is", () => {
    expect(istToIso("2026-11-14T18:00")).toBe("2026-11-14T12:30:00.000Z");
    expect(istToIso("2026-11-14T18:00:30")).toBe("2026-11-14T12:30:30.000Z");
    expect(istToIso("2026-01-01T00:00")).toBe("2025-12-31T18:30:00.000Z");
  });

  it("shows back what was typed", () => {
    expect(formatDateTime(istToIso("2026-11-14T18:00"))).toMatch(/6:00/);
  });

  it("is undefined for blank or not a date", () => {
    expect(istToIso("")).toBeUndefined();
    expect(istToIso("soon")).toBeUndefined();
    expect(istToIso("2026-13-40T99:00")).toBeUndefined();
  });
});
