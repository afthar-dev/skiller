import { describe, expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubSpan, scrubText, scrubUrl, type ScrubbableEvent } from "./scrub";

/** An event shaped like one Sentry records for a failed OTP verify: every place a secret could sit has one. */
function recorded(): ScrubbableEvent {
  return {
    message: "Verify failed for ada@example.com",
    tags: { requestId: "req_8f3a", route: "/sign-in/code" },
    user: { id: "u_1", email: "ada@example.com", ip_address: "10.0.0.1" },
    request: {
      url: "https://api.skiller.test/v1/auth/verify-otp?email=ada%40example.com&next=/home&token=abc",
      query_string: "email=ada%40example.com&page=2",
      method: "POST",
      cookies: { skiller_rt: "rt-secret-value" },
      headers: {
        Authorization: "Bearer eyJhbGciOi.eyJzdWIiOi.sig",
        Cookie: "skiller_rt=rt-secret-value; theme=dark",
        "Content-Type": "application/json",
        "x-request-id": "req_8f3a",
      },
      data: { email: "ada@example.com", code: "123456", accessToken: "eyJhbGciOi.eyJzdWIiOi.sig", note: "hello ada@example.com" },
    },
    extra: { response: { accessToken: "tok", requestId: "req_8f3a" }, owner: "bob@example.org" },
    exception: { values: [{ type: "ApiError", value: "Could not verify ada@example.com" }] },
    breadcrumbs: [
      { category: "fetch", data: { url: "/v1/auth/verify-otp?email=ada@example.com", method: "POST", status_code: 401 } },
      { category: "ui.input", message: "body > input#code" },
      { category: "console", message: "sent code to ada@example.com" },
    ],
  };
}

describe("scrubEvent", () => {
  const out = scrubEvent(recorded())!;
  const text = JSON.stringify(out);

  it("removes the Authorization header and the cookies, whatever their case", () => {
    expect(out.request?.headers).toMatchObject({ Authorization: "[Filtered]", Cookie: "[Filtered]", "Content-Type": "application/json" });
    expect(out.request).not.toHaveProperty("cookies");
    expect(text).not.toContain("rt-secret-value");
    expect(text).not.toContain("eyJhbGciOi");
  });

  it("removes access tokens and the OTP code from the body of an auth request", () => {
    expect(out.request?.data).toMatchObject({ code: "[Filtered]", accessToken: "[Filtered]", email: "[Filtered]" });
    expect(text).not.toContain("123456");
    expect(JSON.stringify(out.extra)).not.toContain('"tok"');
  });

  it("removes email addresses from the URL, the query string, the body text, messages, exceptions and breadcrumbs", () => {
    expect(text).not.toMatch(/ada@example|ada%40example|bob@example/);
    expect(out.request?.url).toContain("email=[Filtered]");
    expect(out.request?.url).toContain("next=/home");
    expect(out.request?.query_string).toBe("email=[Filtered]&page=2");
    expect(out.message).toBe("Verify failed for [email]");
  });

  it("keeps the requestId, other tags and the user's id, and drops the user's email and address", () => {
    expect(out.tags).toEqual({ requestId: "req_8f3a", route: "/sign-in/code" });
    expect(out.user).toEqual({ id: "u_1" });
    expect(JSON.stringify(out.extra)).toContain("req_8f3a");
  });

  it("drops what was typed into a field and keeps other breadcrumbs scrubbed", () => {
    expect(out.breadcrumbs).toHaveLength(2);
    expect(out.breadcrumbs?.[0].data?.url).toBe("/v1/auth/verify-otp?email=[Filtered]");
    expect(out.breadcrumbs?.[1].message).toBe("sent code to [email]");
  });

  it("scrubs a body that arrived as a JSON string, and does not touch the input event", () => {
    const event = recorded();
    event.request = { url: "https://api.skiller.test/v1/auth/verify-otp", data: JSON.stringify({ code: "654321", email: "x@y.io" }) };
    const scrubbed = scrubEvent(event)!;
    expect(String(scrubbed.request?.data)).not.toMatch(/654321|x@y\.io/);
    expect(JSON.stringify(event)).toContain("654321");
  });

  it("keeps a `code` that is not an auth request's (an API error code)", () => {
    const event: ScrubbableEvent = { request: { url: "https://api.skiller.test/v1/courses", data: { code: "WELCOME10" } } };
    expect(scrubEvent(event)?.request?.data).toEqual({ code: "WELCOME10" });
  });
});

describe("scrubBreadcrumb", () => {
  it("scrubs a navigation breadcrumb's addresses", () => {
    const crumb = scrubBreadcrumb({ category: "navigation", data: { from: "/a?email=a@b.co", to: "/sign-in/code?token=zzz" } });
    expect(crumb?.data).toEqual({ from: "/a?email=[Filtered]", to: "/sign-in/code?token=[Filtered]" });
  });
});

describe("scrubText and scrubUrl", () => {
  it("replaces bearer values, JWTs and the refresh cookie in free text", () => {
    expect(scrubText("auth Bearer abc.def-ghi and skiller_rt=xyz; ok")).toBe("auth Bearer [Filtered] and skiller_rt=[Filtered]; ok");
    expect(scrubText("jwt eyJhbGciOiJI.eyJzdWIiOiIx.abc here")).toBe("jwt [Filtered] here");
  });

  it("leaves a plain path alone", () => {
    expect(scrubUrl("/courses/intro?page=2")).toBe("/courses/intro?page=2");
  });
});

describe("scrubValue limits and header names", () => {
  it("redacts the SSR shared-secret header and the visitor-address header, whatever their case", () => {
    const out = scrubEvent({ request: { headers: { "X-Skiller-Server": "s3cr3t-shared-value-0123456789abcdef", "x-skiller-client-ip": "203.0.113.9", accept: "application/json" } } })!;
    expect(out.request?.headers).toEqual({ "X-Skiller-Server": "[Filtered]", "x-skiller-client-ip": "[Filtered]", accept: "application/json" });
  });

  it("does not let a deeply nested value through unscrubbed", () => {
    let deep: unknown = { note: "ada@example.com", token: "tok" };
    for (let i = 0; i < 12; i++) deep = { inner: deep };
    const text = JSON.stringify(scrubEvent({ extra: { deep } as never })!);
    expect(text).not.toContain("ada@example.com");
    expect(text).not.toContain('"tok"');
  });
});

describe("transactions and spans", () => {
  it("scrubs a recorded transaction: its request url, name, spans and trace data", () => {
    const tx: ScrubbableEvent = {
      type: "transaction",
      transaction: "/sign-in/code?email=ada@example.com",
      request: { url: "https://site.test/reset?token=abc&email=ada@example.com", headers: { cookie: "skiller_rt=rt-secret-value" } },
      contexts: { trace: { data: { "http.url": "https://api.skiller.test/v1/auth/verify-otp?email=ada%40example.com&code=123456", "http.query": "?token=abc" } } },
      spans: [
        { description: "GET https://api.skiller.test/v1/x?email=ada@example.com", data: { "http.url": "https://api.skiller.test/v1/x?token=abc", "url.full": "https://a.test/?email=ada@example.com", "http.query": "?token=abc" } },
      ],
    };
    const text = JSON.stringify(scrubEvent(tx)!);
    for (const secret of ["ada@example.com", "ada%40example.com", "rt-secret-value", "abc", "123456"]) expect(text).not.toContain(secret);
    expect(text).toContain("/sign-in/code");
  });

  it("scrubSpan removes emails and secret query values from a span's description and url data", () => {
    const span = scrubSpan({ description: "GET /v1/x?email=ada@example.com", data: { "http.url": "https://a.test/p?token=abc", "http.query": "?email=a@b.co", "http.method": "GET" } });
    expect(JSON.stringify(span)).not.toMatch(/ada@example\.com|a@b\.co|abc/);
    expect(span.data?.["http.method"]).toBe("GET");
  });
});
