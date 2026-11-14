/**
 * Removes secrets and personal data from what is about to leave for Sentry. Used by every runtime's config (client, server, edge)
 * as `beforeSend` and `beforeBreadcrumb`. Pure and dependency-free, so it runs anywhere and is unit-tested with recorded events.
 *
 * Gone: Authorization / cookie headers, the `skiller_rt` cookie, access and refresh tokens, passwords, shared secrets, OTP codes
 * (the `code` of /v1/auth/* requests), anything that looks like a JWT or a Bearer value, and email addresses wherever they appear in
 * text (URLs, query strings, bodies, messages). Kept: everything else, notably the `requestId` tag and the user's id.
 */

export const REDACTED = "[Filtered]";

type Json = Record<string, unknown>;

const SECRET_KEY = /^(authorization|proxy-authorization|cookie|set-cookie|x-ssr-secret|access_?token|refresh_?token|id_?token|token|password|passcode|skiller_rt|otp)$|secret/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const BEARER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g;
const REFRESH_COOKIE = /skiller_rt=[^;\s&]*/gi;
const AUTH_PATH = /\/v1\/auth\//;

/** Text with emails, bearer values, JWTs and the refresh cookie replaced. */
export function scrubText(text: string): string {
  return text.replace(REFRESH_COOKIE, `skiller_rt=${REDACTED}`).replace(BEARER, `$1 ${REDACTED}`).replace(JWT, REDACTED).replace(EMAIL, "[email]");
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** A URL (absolute or not) with secret query values and emails removed. The path stays, so events still say which route failed. */
export function scrubUrl(url: string): string {
  const [base, ...rest] = url.split("?");
  if (rest.length === 0) return scrubText(base);
  const query = rest.join("?");
  const hashAt = query.indexOf("#");
  const search = hashAt === -1 ? query : query.slice(0, hashAt);
  const hash = hashAt === -1 ? "" : query.slice(hashAt);
  const cleaned = search
    .split("&")
    .map((pair) => {
      const eq = pair.indexOf("=");
      if (eq === -1) return scrubText(safeDecode(pair));
      const rawKey = pair.slice(0, eq);
      const key = safeDecode(rawKey);
      const value = safeDecode(pair.slice(eq + 1));
      return SECRET_KEY.test(key) || key === "code" || key === "email" ? `${rawKey}=${REDACTED}` : `${rawKey}=${scrubText(value)}`;
    })
    .join("&");
  return `${scrubText(base)}?${cleaned}${scrubText(hash)}`;
}

/** Walks any value; secret keys are replaced, strings are scrubbed. `code` is dropped too when `dropCode` (a /v1/auth/* body). */
export function scrubValue(value: unknown, dropCode = false, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (value === null || typeof value !== "object" || depth > 8) return value;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, dropCode, depth + 1));
  const out: Json = {};
  for (const [key, item] of Object.entries(value as Json)) {
    out[key] = SECRET_KEY.test(key) || (dropCode && key === "code") || key === "email" ? REDACTED : scrubValue(item, dropCode, depth + 1);
  }
  return out;
}

/** The Sentry fields this module touches. Typed loosely on purpose: it accepts Sentry's ErrorEvent and a plain recorded object alike. */
export type ScrubbableBreadcrumb = { category?: string; message?: string; data?: Json; [key: string]: unknown };

export type ScrubbableEvent = {
  message?: string;
  request?: Json;
  user?: Json;
  extra?: Json;
  contexts?: Json;
  tags?: Json;
  exception?: { values?: { value?: string; [key: string]: unknown }[] };
  breadcrumbs?: ScrubbableBreadcrumb[];
  [key: string]: unknown;
};

/** A body sent as text: JSON is scrubbed field by field, anything else as plain text. */
function scrubBody(body: string, dropCode: boolean): string {
  try {
    return JSON.stringify(scrubValue(JSON.parse(body), dropCode));
  } catch {
    return scrubText(body);
  }
}

export function scrubBreadcrumb<T extends ScrubbableBreadcrumb>(crumb: T): T | null {
  // What a person types into a field is never worth keeping.
  if (crumb.category === "ui.input") return null;
  const out: ScrubbableBreadcrumb = { ...crumb };
  if (typeof out.message === "string") out.message = scrubText(out.message);
  if (out.data) {
    const url = typeof out.data.url === "string" ? out.data.url : typeof out.data.to === "string" ? out.data.to : "";
    const data = scrubValue(out.data, AUTH_PATH.test(url)) as Json;
    for (const key of ["url", "from", "to"]) if (typeof out.data[key] === "string") data[key] = scrubUrl(out.data[key]);
    out.data = data;
  }
  return out as T;
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T | null {
  const out: ScrubbableEvent = { ...event };
  if (typeof out.message === "string") out.message = scrubText(out.message);

  if (out.request) {
    const req: Json = { ...out.request };
    const auth = typeof req.url === "string" && AUTH_PATH.test(req.url);
    if (typeof req.url === "string") req.url = scrubUrl(req.url);
    if ("query_string" in req) {
      req.query_string = typeof req.query_string === "string" ? scrubUrl(`?${req.query_string}`).slice(1) : scrubValue(req.query_string);
    }
    delete req.cookies;
    if ("headers" in req) req.headers = scrubValue(req.headers);
    if ("data" in req) req.data = typeof req.data === "string" ? scrubBody(req.data, auth) : scrubValue(req.data, auth);
    out.request = req;
  }

  if (out.user) {
    // Only the id says who without saying more.
    const id = out.user.id;
    out.user = id === undefined ? {} : { id };
  }
  if (out.extra) out.extra = scrubValue(out.extra) as Json;
  if (out.contexts) out.contexts = scrubValue(out.contexts) as Json;
  if (out.tags) out.tags = scrubValue(out.tags) as Json;
  if (out.exception?.values) {
    out.exception = {
      ...out.exception,
      values: out.exception.values.map((v) => ({ ...v, ...(typeof v.value === "string" ? { value: scrubText(v.value) } : {}) })),
    };
  }
  if (out.breadcrumbs) out.breadcrumbs = out.breadcrumbs.map((b) => scrubBreadcrumb(b)).filter((b): b is ScrubbableBreadcrumb => b !== null);
  return out as T;
}
