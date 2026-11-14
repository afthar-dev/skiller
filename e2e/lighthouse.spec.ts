import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
import { seedPublishedCourse } from "./support/seed-course";
import { urls } from "./support/ports";
import { expect, test } from "./support/test";

const root = resolve(__dirname, "..");
const outDir = resolve(root, ".lighthouseci");
const CATEGORIES = ["performance", "accessibility", "best-practices", "seo"] as const;

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

// Lighthouse CI against the production build and the e2e backend: the landing page and one seeded course page, mobile, three runs each.
// The thresholds live in lighthouserc.json (performance 85, accessibility 95, SEO 95, best practices 90); this spec only runs it and prints the scores.
test("lighthouse budget on the landing page and a course page", async () => {
  test.setTimeout(15 * 60_000);
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article", "article", "quiz", "article"], freePreview: 1 });
  const pages = [`${urls.web}/`, `${urls.web}/courses/${course.slug}`];

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  let failure: unknown;
  try {
    execFileSync("pnpm", ["exec", "lhci", "autorun", ...pages.map((p) => `--collect.url=${p}`)], {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { ...process.env, CHROME_PATH: chromium.executablePath(), LHCI_BUILD_CONTEXT__CURRENT_HASH: "local" },
    });
  } catch (e) {
    failure = e;
  }

  // Median score of the runs per page and category, whatever the verdict.
  const reports = readdirSync(outDir).filter((f) => /^lhr-.*\.json$/.test(f)).map((f) => JSON.parse(readFileSync(resolve(outDir, f), "utf8")));
  const rows = pages.map((url) => {
    const runs = reports.filter((r) => r.finalUrl === url || r.requestedUrl === url);
    const scores = Object.fromEntries(CATEGORIES.map((c) => [c, Math.round(100 * median(runs.map((r) => r.categories[c].score)))]));
    return { url: url.replace(urls.web, "") || "/", runs: runs.length, ...scores };
  });
  console.log(`LIGHTHOUSE MEDIAN SCORES (mobile)\n${JSON.stringify(rows, null, 2)}`);
  if (failure) throw failure;
  expect(rows.every((r) => r.runs === 3)).toBe(true);
});
