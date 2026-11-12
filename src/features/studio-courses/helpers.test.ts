import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { isLocked, markdownIssues, paiseToRupees, publishReasons, rupeesToPaise, statusOf } from "./helpers";

const err = (code: string, details: unknown) => new ApiError({ status: 422, code, message: "m", details });

describe("markdownIssues", () => {
  it("lists issues with their line", () => {
    const issues = markdownIssues(err("MARKDOWN_UNSAFE", { issues: [{ line: 3, kind: "html", value: "<b>" }, { line: 7, kind: "link", value: "javascript:x" }] }));
    expect(issues).toEqual([
      { line: 3, kind: "html", value: "<b>" },
      { line: 7, kind: "link", value: "javascript:x" },
    ]);
  });
  it("is null for other errors and empty when the details are missing", () => {
    expect(markdownIssues(err("VALIDATION_FAILED", {}))).toBeNull();
    expect(markdownIssues(new Error("x"))).toBeNull();
    expect(markdownIssues(err("MARKDOWN_UNSAFE", null))).toEqual([]);
  });
});

describe("statusOf", () => {
  it("calls a draft with a rejection reason Rejected", () => {
    expect(statusOf({ status: "DRAFT", rejectionReason: "Audio is unclear" }).label).toBe("Rejected");
    expect(statusOf({ status: "DRAFT", rejectionReason: null }).label).toBe("Draft");
    expect(statusOf({ status: "IN_REVIEW", rejectionReason: null }).label).toBe("In review");
    expect(statusOf({ status: "PUBLISHED", rejectionReason: null }).label).toBe("Published");
    expect(statusOf({ status: "ARCHIVED", rejectionReason: null }).label).toBe("Archived");
  });
  it("locks content only while in review", () => {
    expect(isLocked({ status: "IN_REVIEW" })).toBe(true);
    expect(isLocked({ status: "DRAFT" })).toBe(false);
    expect(isLocked({ status: "PUBLISHED" })).toBe(false);
  });
});

describe("price text", () => {
  it("turns rupees into paise without floating point", () => {
    expect(rupeesToPaise("499")).toBe("49900");
    expect(rupeesToPaise("499.5")).toBe("49950");
    expect(rupeesToPaise("0")).toBe("0");
    expect(rupeesToPaise("0.07")).toBe("7");
    expect(rupeesToPaise(" 1000000 ")).toBe("100000000");
  });
  it("refuses anything that is not an amount", () => {
    for (const bad of ["", "abc", "-5", "1.234", "1,000", "₹5", "1e3"]) expect(rupeesToPaise(bad)).toBeNull();
  });
  it("shows paise as rupees", () => {
    expect(paiseToRupees("49900")).toBe("499");
    expect(paiseToRupees("49950")).toBe("499.50");
    expect(paiseToRupees("0")).toBe("0");
    expect(paiseToRupees("7")).toBe("0.07");
  });
});

describe("publishReasons", () => {
  it("reads the checklist", () => {
    expect(publishReasons(err("COURSE_NOT_PUBLISHABLE", { reasons: [{ code: "NO_THUMBNAIL", message: "Add a thumbnail" }] }))).toEqual([{ code: "NO_THUMBNAIL", message: "Add a thumbnail" }]);
    expect(publishReasons(err("OTHER", {}))).toBeNull();
  });
});
