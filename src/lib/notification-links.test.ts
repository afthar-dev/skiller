import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { legacyRedirects } from "./redirects";

/**
 * Every in-app link the backend writes into a notification or an e-mail (a `link:` literal in skiller-backend/src), with a sample value for
 * each placeholder. Stored notifications keep their old links for ever, so each one must land on a real page, directly or by one redirect.
 */
const backendLinks: string[] = [
  "/wallet",
  "/reels/r1",
  "/studio/courses/c1",
  "/orders/o1",
  "/admin/payouts",
  "/admin/payouts?status=REQUESTED",
  "/me/certificates",
  "/me",
  "/admin/payout-accounts?flagged=true",
  "/studio/courses/c1/questions",
  "/studio/courses/c1/reviews",
  "/messages/m1",
  "/learn/intro/lessons/l1",
  "/courses/intro/reviews",
  "/admin/campaigns/cp1",
  "/admin/finance/reconciliation",
  "/admin/courses/review-queue",
  "/admin/orders/o1",
  "/admin/refunds",
];

function matchSource(source: string, pathname: string): Record<string, string> | null {
  const names: string[] = [];
  const pattern = source
    .split("/")
    .map((part) => {
      if (!part) return "";
      if (/^:(\w+)\*$/.test(part)) return `(?:/(.*))?`;
      const one = /^:(\w+)$/.exec(part);
      if (one) {
        names.push(one[1]);
        return `/([^/]+)`;
      }
      return `/${part}`;
    })
    .join("");
  const m = new RegExp(`^${pattern}$`).exec(pathname);
  if (!m) return null;
  return Object.fromEntries(names.map((n, i) => [n, m[i + 1]]));
}

function redirectOf(pathname: string): string | null {
  for (const r of legacyRedirects) {
    const params = matchSource(r.source, pathname);
    if (params) return r.destination.replace(/:(\w+)/g, (_, n: string) => params[n] ?? "");
  }
  return null;
}

/** The URL path of every src/app page.tsx, as a RegExp: `(group)` folders vanish and `[param]` is one segment. */
function pageRoutes(): RegExp[] {
  const root = path.resolve(__dirname, "../app");
  const out: RegExp[] = [];
  const walk = (dir: string, segs: string[]) => {
    for (const name of readdirSync(dir)) {
      const file = path.join(dir, name);
      if (statSync(file).isDirectory()) {
        walk(file, /^\(.*\)$/.test(name) ? segs : [...segs, name]);
      } else if (name === "page.tsx") {
        const body = segs.map((s) => (/^\[.+\]$/.test(s) ? "[^/]+" : s)).join("/");
        out.push(new RegExp(`^/${body}$`));
      }
    }
  };
  walk(root, []);
  return out;
}

describe("links the backend emits in notifications", () => {
  const routes = pageRoutes();

  for (const link of backendLinks) {
    it(`${link} lands on a real page`, () => {
      const pathname = link.split("?")[0];
      const target = redirectOf(pathname) ?? pathname;
      // One hop only: the destination of a redirect is a page, not another redirect.
      expect(redirectOf(target)).toBeNull();
      expect(routes.some((r) => r.test(target)), `${link} -> ${target}`).toBe(true);
    });
  }
});
