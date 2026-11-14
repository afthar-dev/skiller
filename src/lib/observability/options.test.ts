import { describe, expect, it } from "vitest";
import { parseDsn, sentryCspReportUri, sentryIngestOrigin } from "./dsn";
import { sentryOptions } from "./options";

const DSN = "https://abc123@o1.ingest.sentry.io/42";

describe("sentryOptions", () => {
  it("is null without a DSN, so Sentry is never started and nothing is sent", () => {
    expect(sentryOptions(undefined)).toBeNull();
    expect(sentryOptions("")).toBeNull();
    expect(sentryOptions("not a dsn")).toBeNull();
  });

  it("samples 10% of traces in production and none elsewhere, with no default PII", () => {
    expect(sentryOptions(DSN, "production")).toMatchObject({ dsn: DSN, tracesSampleRate: 0.1, sendDefaultPii: false });
    expect(sentryOptions(DSN, "development")?.tracesSampleRate).toBe(0);
    expect(sentryOptions(DSN, "test")?.tracesSampleRate).toBe(0);
  });

  it("scrubs through beforeSend and beforeBreadcrumb", () => {
    const options = sentryOptions(DSN, "production")!;
    expect(options.beforeSend({ message: "a@b.co" } as never)?.message).toBe("[email]");
    expect(options.beforeBreadcrumb({ category: "ui.input" } as never)).toBeNull();
  });
});

describe("dsn", () => {
  it("derives the ingest origin and the CSP report address", () => {
    expect(parseDsn(DSN)).toEqual({ origin: "https://o1.ingest.sentry.io", key: "abc123", project: "42" });
    expect(sentryIngestOrigin(DSN)).toBe("https://o1.ingest.sentry.io");
    expect(sentryCspReportUri(DSN)).toBe("https://o1.ingest.sentry.io/api/42/security/?sentry_key=abc123");
    expect(sentryCspReportUri("")).toBeUndefined();
  });
});
