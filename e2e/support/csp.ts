import type { BrowserContext } from "@playwright/test";

/** Every securitypolicyviolation the pages of this worker's current test have raised. The shared test fixture fails the test if any. */
export const violations: string[] = [];

const watched = new WeakSet<BrowserContext>();

/**
 * What this fixture sees, and what it does not:
 * - Seen: securitypolicyviolation events raised in any document or iframe of the context (scripts, images, connections, frames...), and
 *   the browser's console lines about a policy ("Refused to ... Content Security Policy"), which is how a violation inside a web worker
 *   (the hls.js blob worker) shows up.
 * - Not seen: frame-ancestors violations (reported to the framed document, not the page that did the framing), and anything raised in a
 *   popup window of another origin (Razorpay's own page has its own policy). The real Razorpay checkout.js never runs here (a fake stands
 *   in); that is covered by the staging gate in docs/deploy.md.
 *
 * Makes every page and frame of `context` report securitypolicyviolation events (blocked scripts, images, connections, frames...).
 * Safe to call twice on the same context.
 */
export async function watchCsp(context: BrowserContext): Promise<BrowserContext> {
  if (watched.has(context)) return context;
  watched.add(context);
  await context.exposeBinding("__reportCspViolation", (source, text: string) => {
    violations.push(`${text} (page ${source.page.url()})`);
  });
  // Violations inside workers never reach a document listener; Chromium prints them to the console instead.
  context.on("console", (message) => {
    const text = message.text();
    if (message.type() !== "error" || !/Content[ -]Security[ -]Policy/i.test(text) || text.includes("default-src 'none'")) return;
    violations.push(`console: ${text.slice(0, 300)} (page ${message.location().url})`);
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
