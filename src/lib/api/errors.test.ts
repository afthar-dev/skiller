import { describe, expect, it } from "vitest";
import { ApiError, fieldErrors, friendlyMessage, unwrap } from "./errors";

const apiError = (code: string, details: unknown = null, status = 400) =>
  new ApiError({ status, code, message: "raw server text", details, requestId: "req_9" });

describe("errors", () => {
  it("maps VALIDATION_FAILED details.fields to field errors", () => {
    const e = apiError("VALIDATION_FAILED", { fields: { email: ["Invalid email", "Other"], name: ["Required"] } });
    expect(fieldErrors(e)).toEqual({ email: "Invalid email", name: "Required" });
  });

  it("returns no field errors for other errors", () => {
    expect(fieldErrors(apiError("NOT_FOUND"))).toEqual({});
    expect(fieldErrors(new Error("x"))).toEqual({});
  });

  it("falls back to a generic message containing requestId for an unknown code", () => {
    const msg = friendlyMessage(apiError("SOMETHING_NEW", null, 500));
    expect(msg).toMatch(/something went wrong/i);
    expect(msg).toContain("req_9");
    expect(msg).not.toContain("raw server text");
  });

  it("gives a specific message for a known code", () => {
    expect(friendlyMessage(apiError("RATE_LIMITED", null, 429))).toMatch(/too many/i);
  });

  it("gives a network message for non-API errors", () => {
    expect(friendlyMessage(new TypeError("Failed to fetch"))).toMatch(/connection|network/i);
  });

  it("tells an expired or locked code from a wrong one: the next step is a new code", () => {
    expect(friendlyMessage(apiError("OTP_EXPIRED"))).toMatch(/expired.*new code/i);
    expect(friendlyMessage(apiError("OTP_LOCKED", null, 429))).toMatch(/new code/i);
    expect(friendlyMessage(apiError("OTP_INVALID"))).toMatch(/not correct/i);
  });

  it("says how long to wait when the server says so", () => {
    expect(friendlyMessage(apiError("RATE_LIMITED", { retryAfterSec: 840 }, 429))).toMatch(/14 minutes/);
    expect(friendlyMessage(apiError("RATE_LIMITED", { retryAfterSec: 45 }, 429))).toMatch(/45 seconds/);
    expect(friendlyMessage(apiError("RATE_LIMITED", { retryAfterSec: 1 }, 429))).toContain("in 1 second.");
    expect(friendlyMessage(apiError("RATE_LIMITED", null, 429))).toMatch(/wait a moment/i);
  });

  it("unwrap throws on a failed request whose body is empty (a gateway 502) instead of returning undefined", () => {
    for (const status of [400, 502, 503]) {
      expect(() => unwrap({ error: undefined, response: { status } as Response })).toThrow(ApiError);
    }
    try {
      unwrap({ error: undefined, response: { status: 502 } as Response });
    } catch (e) {
      expect(e).toMatchObject({ status: 502, code: "UNKNOWN" });
    }
    expect(unwrap({ data: undefined, response: { status: 204 } as Response })).toBeUndefined();
  });

  it("unwrap returns data and throws ApiError on error", () => {
    expect(unwrap({ data: { a: 1 }, response: new Response() })).toEqual({ a: 1 });
    const body = { error: { code: "NOT_FOUND", message: "m", details: { x: 1 } }, requestId: "r1" };
    try {
      unwrap({ error: body, response: new Response(null, { status: 404 }) });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ApiError);
      expect(e).toMatchObject({ status: 404, code: "NOT_FOUND", details: { x: 1 }, requestId: "r1" });
    }
  });

  it("explains checkout refusals in plain words", () => {
    expect(friendlyMessage(apiError("COUPON_EXPIRED", null, 422))).toBe("This coupon has expired.");
    expect(friendlyMessage(apiError("COUPON_ALREADY_USED", null, 409))).toBe("You have already used this coupon.");
    expect(friendlyMessage(apiError("ITEM_NOT_PURCHASABLE", { reason: "COURSE_ALREADY_ENROLLED" }, 409))).toBe("You already have this course.");
    expect(friendlyMessage(apiError("ITEM_NOT_PURCHASABLE", null, 409))).toBe("This item cannot be bought right now.");
  });

  it("explains learning refusals in plain words", () => {
    expect(friendlyMessage(apiError("QUIZ_COOLDOWN", { retryAfterSec: 42 }, 429))).toBe("Wait 42 seconds before trying this quiz again.");
    expect(friendlyMessage(apiError("QUIZ_COOLDOWN", null, 429))).toBe("Wait a minute before trying this quiz again.");
    expect(friendlyMessage(apiError("QA_NOT_ALLOWED", null, 403))).toMatch(/enrol/i);
    expect(friendlyMessage(apiError("REVIEW_NOT_ALLOWED", null, 403))).toMatch(/enrolled learners/i);
    expect(friendlyMessage(apiError("CERTIFICATE_NAME_SET", null, 409))).toMatch(/already/i);
    expect(friendlyMessage(apiError("CERTIFICATE_REVOKED", null, 410))).toMatch(/revoked/i);
    expect(friendlyMessage(apiError("CERTIFICATE_NAME_INVALID", null, 422))).toMatch(/name/i);
  });
});
