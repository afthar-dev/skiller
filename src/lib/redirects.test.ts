import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { legacyRedirects, tokenLinkRedirect } from "./redirects";

/** Matches a path against a Next redirect source, which here only uses `:name` (one segment) and `:name*` (any rest, even none). */
function match(source: string, pathname: string): Record<string, string> | null {
  const names: string[] = [];
  const pattern = source
    .split("/")
    .map((part) => {
      if (!part) return "";
      const rest = /^:(\w+)\*$/.exec(part);
      if (rest) return `(?:/(.*))?`;
      const one = /^:(\w+)$/.exec(part);
      if (one) {
        names.push(one[1]);
        return `/([^/]+)`;
      }
      return `/${part}`;
    })
    .join("");
  const rest = [...source.matchAll(/:(\w+)\*/g)].map((m) => m[1]);
  const m = new RegExp(`^${pattern}$`).exec(pathname);
  if (!m) return null;
  const params: Record<string, string> = {};
  names.forEach((n, i) => (params[n] = m[i + 1]));
  rest.forEach((n) => (params[n] = m[m.length - 1] ?? ""));
  return params;
}

/** Where a path goes, or null when no row applies. First matching row wins, as in Next. */
function resolve(pathname: string): { destination: string; permanent: boolean } | null {
  for (const r of legacyRedirects) {
    const params = match(r.source, pathname);
    if (params) return { destination: r.destination.replace(/:(\w+)/g, (_, n: string) => params[n] ?? ""), permanent: r.permanent };
  }
  return null;
}

/** Each old address of the old app, a sample real path for it, and the one place it must land. */
const table: [string, string, string][] = [
  ["/login", "/login", "/sign-in"],
  ["/register", "/register", "/sign-in"],
  ["/verify-otp", "/verify-otp", "/sign-in"],
  ["/forgot-password", "/forgot-password", "/sign-in"],
  ["/change-password", "/change-password", "/sign-in"],
  ["/dashboard", "/dashboard", "/home"],
  ["/c/:username", "/c/ada", "/u/ada"],
  ["/billing/plans", "/billing/plans", "/settings/plan"],
  ["/billing/me", "/billing/me", "/settings/plan"],
  ["/wallet/:path*", "/wallet", "/studio/earnings"],
  ["/wallet/:path*", "/wallet/transactions/9", "/studio/earnings"],
  ["/withdrawals/:path*", "/withdrawals", "/studio/earnings"],
  ["/withdrawals/:path*", "/withdrawals/42", "/studio/earnings"],
  ["/posts/:path*", "/posts/123", "/reels"],
  ["/posts/:path*", "/posts", "/reels"],
  ["/feed", "/feed", "/reels"],
];

describe("legacy redirects", () => {
  it("sends the old category path to /categories permanently", () => {
    expect(legacyRedirects).toContainEqual({ source: "/courses/category/:category", destination: "/categories/:category", permanent: true });
    expect(resolve("/courses/category/design")).toEqual({ destination: "/categories/design", permanent: true });
  });

  for (const [source, sample, destination] of table) {
    it(`${sample} goes to ${destination} in one permanent hop (${source})`, () => {
      expect(legacyRedirects.some((r) => r.source === source && r.destination.startsWith(destination.split("/").slice(0, 2).join("/")))).toBe(true);
      const hop = resolve(sample);
      expect(hop).toEqual({ destination, permanent: true });
      // One hop: where it lands is not itself an old address.
      expect(resolve(hop!.destination)).toBeNull();
    });
  }

  it("every row is permanent and no destination is another row's source", () => {
    for (const r of legacyRedirects) {
      expect(r.permanent).toBe(true);
      expect(resolve(r.destination.replace(/:\w+/g, "x"))).toBeNull();
    }
  });

  it("leaves the current addresses alone", () => {
    for (const p of ["/", "/courses", "/courses/intro", "/categories/design", "/u/ada", "/sign-in", "/home", "/reels", "/studio/earnings", "/settings/plan", "/cart", "/feeds"]) {
      expect(resolve(p)).toBeNull();
    }
  });
});

describe("the retired /soon page", () => {
  it("no file in src points at /soon", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const file = path.join(dir, name);
        if (statSync(file).isDirectory()) walk(file);
        else if (/\.(tsx?|mdx?|css)$/.test(name) && !name.endsWith("redirects.test.ts") && /["'`(]\/soon\b/.test(readFileSync(file, "utf8"))) hits.push(file);
      }
    };
    walk(path.resolve(__dirname, ".."));
    expect(hits).toEqual([]);
  });
});

describe("tokenLinkRedirect", () => {
  it("sends the old reset and verification links, bare or with a token, to the sign-in page", () => {
    for (const p of ["/reset-password", "/reset-password/tok", "/verify-email", "/verify-email/tok"]) expect(tokenLinkRedirect(p)).toBe("/sign-in");
  });

  it("is not in the config table (a config redirect would carry the query token along), and its destination is not itself legacy", () => {
    expect(legacyRedirects.some((r) => /reset-password|verify-email/.test(r.source))).toBe(false);
    expect(resolve("/sign-in")).toBeNull();
    expect(tokenLinkRedirect("/sign-in")).toBeNull();
    expect(tokenLinkRedirect("/reset-passwords")).toBeNull();
  });
});
