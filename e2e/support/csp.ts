import type { BrowserContext } from "@playwright/test";

/** Every securitypolicyviolation the pages of this worker's current test have raised. The shared test fixture fails the test if any. */
export const violations: string[] = [];

const watched = new WeakSet<BrowserContext>();

/**
 * Makes every page and frame of `context` report securitypolicyviolation events (blocked scripts, images, connections, frames...).
 * Safe to call twice on the same context.
 */
export async function watchCsp(context: BrowserContext): Promise<BrowserContext> {
  if (watched.has(context)) return context;
  watched.add(context);
  await context.exposeBinding("__reportCspViolation", (source, text: string) => {
    violations.push(`${text} (page ${source.page.url()})`);
  });
  await context.addInitScript(() => {
    document.addEventListener(
      "securitypolicyviolation",
      (e) => {
        // The admin email preview carries its own deliberate "nothing loads" policy; what it blocks is the point, not a bug.
        if (e.originalPolicy.startsWith("default-src 'none'")) return;
        const report = (window as unknown as { __reportCspViolation: (text: string) => void }).__reportCspViolation;
        report(`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} at ${e.sourceFile || "page"}:${e.lineNumber} [${e.disposition}]`);
      },
      true,
    );
  });
  return context;
}
