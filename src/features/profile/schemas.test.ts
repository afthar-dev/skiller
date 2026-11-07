import { describe, expect, it } from "vitest";
import { basicsSchema, educationListSchema, experienceListSchema, portfolioListSchema, skillsSchema } from "./schemas";

const ok = (r: { success: boolean }) => r.success;
const exp = (o: object = {}) => ({ title: "Designer", company: "Acme", startDate: "2022-01-01", endDate: "", description: "", ...o });

describe("basicsSchema", () => {
  const base = { displayName: "Ada", headline: "", about: "", location: "" };
  it("accepts the limits", () => {
    expect(
      ok(basicsSchema.safeParse({ displayName: "a".repeat(80), headline: "h".repeat(120), about: "x".repeat(5000), location: "l".repeat(80) })),
    ).toBe(true);
  });
  it("requires a display name of 1 to 80 characters", () => {
    expect(ok(basicsSchema.safeParse({ ...base, displayName: "   " }))).toBe(false);
    expect(ok(basicsSchema.safeParse({ ...base, displayName: "a".repeat(81) }))).toBe(false);
  });
  it("rejects over-long headline, about and location", () => {
    expect(ok(basicsSchema.safeParse({ ...base, headline: "h".repeat(121) }))).toBe(false);
    expect(ok(basicsSchema.safeParse({ ...base, about: "x".repeat(5001) }))).toBe(false);
    expect(ok(basicsSchema.safeParse({ ...base, location: "l".repeat(81) }))).toBe(false);
  });
});

describe("skillsSchema", () => {
  it("allows 50 skills of 40 characters", () => {
    expect(ok(skillsSchema.safeParse({ items: Array.from({ length: 50 }, () => "s".repeat(40)) }))).toBe(true);
  });
  it("rejects a 51st skill and a 41 character skill", () => {
    expect(ok(skillsSchema.safeParse({ items: Array.from({ length: 51 }, () => "s") }))).toBe(false);
    expect(ok(skillsSchema.safeParse({ items: ["s".repeat(41)] }))).toBe(false);
  });
});

describe("portfolioListSchema", () => {
  const item = { title: "Site", url: "", description: "" };
  it("allows 30 items and rejects 31", () => {
    expect(ok(portfolioListSchema.safeParse({ items: Array.from({ length: 30 }, () => item) }))).toBe(true);
    expect(ok(portfolioListSchema.safeParse({ items: Array.from({ length: 31 }, () => item) }))).toBe(false);
  });
  it("only accepts http(s) links", () => {
    expect(ok(portfolioListSchema.safeParse({ items: [{ ...item, url: "https://example.com" }] }))).toBe(true);
    expect(ok(portfolioListSchema.safeParse({ items: [{ ...item, url: "javascript:alert(1)" }] }))).toBe(false);
  });
});

describe("experienceListSchema", () => {
  it("requires a start date", () => {
    expect(ok(experienceListSchema.safeParse({ items: [exp({ startDate: "" })] }))).toBe(false);
  });
  it("limits title and company to 120 characters", () => {
    expect(ok(experienceListSchema.safeParse({ items: [exp({ title: "t".repeat(120), company: "c".repeat(120) })] }))).toBe(true);
    expect(ok(experienceListSchema.safeParse({ items: [exp({ title: "t".repeat(121) })] }))).toBe(false);
    expect(ok(experienceListSchema.safeParse({ items: [exp({ company: "c".repeat(121) })] }))).toBe(false);
  });
  it("rejects an end date before the start date and flags the end date field", () => {
    const r = experienceListSchema.safeParse({ items: [exp({ startDate: "2022-05-01", endDate: "2022-04-30" })] });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(["items", 0, "endDate"]);
    expect(ok(experienceListSchema.safeParse({ items: [exp({ startDate: "2022-05-01", endDate: "2022-05-01" })] }))).toBe(true);
  });
  it("allows a current role with no end date", () => {
    expect(ok(experienceListSchema.safeParse({ items: [exp()] }))).toBe(true);
  });
});

describe("educationListSchema", () => {
  it("needs a school and years within 1900 to 2100", () => {
    const row = { school: "MIT", degree: "", field: "", startYear: "", endYear: "" };
    expect(ok(educationListSchema.safeParse({ items: [row] }))).toBe(true);
    expect(ok(educationListSchema.safeParse({ items: [{ ...row, school: "" }] }))).toBe(false);
    expect(ok(educationListSchema.safeParse({ items: [{ ...row, startYear: "1899" }] }))).toBe(false);
    expect(ok(educationListSchema.safeParse({ items: [{ ...row, endYear: "2101" }] }))).toBe(false);
  });
});
