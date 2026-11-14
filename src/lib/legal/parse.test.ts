import { describe, expect, it } from "vitest";
import { fillPlaceholders, formatUpdated, isLegalSlug, parseLegal } from "./parse";

const BOM = String.fromCharCode(0xfeff);
const ok = "---\ntitle: Terms of Use\nupdated: 2026-11-14\nstatus: draft\n---\n\nBody **here**.\n";

describe("parseLegal", () => {
  it("reads the front matter and the body", () => {
    expect(parseLegal("terms", ok)).toEqual({ slug: "terms", title: "Terms of Use", updated: "2026-11-14", status: "draft", body: "Body **here**." });
    expect(parseLegal("terms", ok.replace(/\n/g, "\r\n")).title).toBe("Terms of Use");
  });

  it("ignores a byte order mark in front of the front matter", () => {
    expect(parseLegal("terms", BOM + ok).title).toBe("Terms of Use");
  });

  it("refuses a quoted or capitalised status, exactly as the build gate does", () => {
    expect(() => parseLegal("terms", ok.replace("draft", '"final"'))).toThrow(/status/);
    expect(() => parseLegal("terms", ok.replace("draft", "Final"))).toThrow(/status/);
  });

  it("refuses a file without front matter, a bad date or an unknown status", () => {
    expect(() => parseLegal("terms", "just text")).toThrow(/front matter/);
    expect(() => parseLegal("terms", ok.replace("2026-11-14", "yesterday"))).toThrow(/updated/);
    expect(() => parseLegal("terms", ok.replace("draft", "maybe"))).toThrow(/status/);
  });
});

describe("helpers", () => {
  it("knows the four documents only", () => {
    expect(["terms", "privacy", "refunds", "grievance"].every(isLegalSlug)).toBe(true);
    expect(isLegalSlug("cookies")).toBe(false);
    expect(isLegalSlug("../etc/passwd")).toBe(false);
  });

  it("fills the grievance officer from env, with a mailto link, and says so when unset", () => {
    const body = "{{GRIEVANCE_OFFICER_NAME}} / {{GRIEVANCE_OFFICER_EMAIL}}";
    expect(fillPlaceholders(body, { name: "A Person", email: "g@example.com" })).toBe("A Person / [g@example.com](mailto:g@example.com)");
    expect(fillPlaceholders(body, {})).toBe("to be announced / to be announced");
  });

  it("writes the date as a calendar date", () => {
    expect(formatUpdated("2026-11-14")).toBe("14 November 2026");
  });
});
