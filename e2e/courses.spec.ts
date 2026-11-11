import type { Page } from "@playwright/test";
import { signUpTo } from "./support/learner";
import { urls } from "./support/ports";
import { flagCourse, seedPublishedCourse } from "./support/seed-course";
import { expect, test } from "./support/test";

test("free-preview lesson opens signed out; other lessons need enrolment", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article", "article"], freePreview: 1 });
  const [preview, locked] = course.lessons;

  // A visitor with no account opens the preview from the course page.
  await page.goto(`/courses/${course.slug}`);
  await page.getByRole("link", { name: /Reading 1/ }).click();
  await expect(page).toHaveURL(`/courses/${course.slug}/preview/${preview.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();
  await expect(page.getByText("This is the text of Reading 1.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mark complete" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: /Sign in/ })).toHaveCount(0);

  // The other lesson is locked on the course page, and its address asks them to sign in.
  await page.goto(`/courses/${course.slug}`);
  await expect(page.getByRole("link", { name: /Reading 2/ })).toHaveCount(0);
  await page.goto(`/courses/${course.slug}/preview/${locked.id}`);
  await expect(page.getByRole("heading", { name: "Sign in to open this lesson" })).toBeVisible();
  // The learning area itself sends a visitor to sign-in.
  await page.goto(`/learn/${course.slug}/lessons/${locked.id}`);
  await expect(page).toHaveURL(/\/sign-in\?next=/);

  // Signed in but not enrolled: the preview still opens, the other lesson says no.
  await signUpTo(page, `/courses/${course.slug}/preview/${preview.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();
  await page.goto(`/courses/${course.slug}/preview/${locked.id}`);
  await expect(page.getByText("You don't have access to this lesson")).toBeVisible();
});

test("a signed-in learner whose access token has expired still opens a preview", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"], freePreview: 1 });
  await signUpTo(page, `/courses/${course.slug}`);

  // The first lesson call goes out with a token the API refuses (401); the app must refresh the session and ask again.
  let refused = 0;
  await page.route("**/v1/learn/lessons/*", async (route) => {
    if (refused === 0 && route.request().method() === "GET" && !route.request().url().includes("/questions")) {
      refused += 1;
      return route.continue({ headers: { ...route.request().headers(), authorization: "Bearer expired.token.value" } });
    }
    return route.continue();
  });
  await page.goto(`/courses/${course.slug}/preview/${course.lessons[0].id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();
  expect(refused).toBe(1);
});

test("flagged course page is a 404 and leaves the catalog", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  // Checked on the API, not through the web app: the web app caches what it reads for a minute, and this test must not leave a copy behind.
  expect((await page.request.get(`${urls.api}/v1/courses/${course.slug}`)).status()).toBe(200);
  await expect
    .poll(async () => (await (await page.request.get(`${urls.api}/v1/courses?q=${course.word}`)).json()).items.length, { timeout: 20_000 })
    .toBe(1);

  await flagCourse(course.id);

  const response = await page.goto(`/courses/${course.slug}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  expect(await page.content()).not.toContain(course.title);

  await page.goto(`/courses?q=${course.word}`);
  await expect(page.getByRole("heading", { name: "No courses match" })).toBeVisible();
  await expect(page.getByRole("link", { name: course.title })).toHaveCount(0);
});

/** Opens the filter controls where the layout puts them: chips on a wide screen, a sheet on a phone. */
async function pickPrice(page: Page, label: "Paid" | "Free") {
  const filters = page.getByRole("button", { name: /^Filters/ });
  if (await filters.isVisible()) {
    await filters.click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.getByRole("button", { name: label, exact: true }).click();
    await sheet.getByRole("button", { name: "Show courses" }).click();
  } else {
    await page.getByRole("button", { name: label, exact: true }).click();
  }
}

const courseHrefs = (page: Page) => page.locator("main article h3 a").evaluateAll((links) => links.map((a) => (a as HTMLAnchorElement).getAttribute("href")));

test("catalog filters survive reload and Load more adds no duplicates", async ({ page }) => {
  test.setTimeout(180_000);
  // 13 paid courses (one more than a page) and 1 free one, all matching the same word.
  const word = `Plover${Date.now().toString(36)}`;
  const paid = await Promise.all(Array.from({ length: 13 }, () => seedPublishedCourse({ price: "19900", lessons: ["article"], word })));
  const free = await seedPublishedCourse({ price: "0", lessons: ["article"], word });
  await expect
    .poll(async () => (await (await page.request.get(`${urls.api}/v1/courses?q=${word}&limit=50`)).json()).items.length, { timeout: 40_000 })
    .toBe(14);

  await page.goto(`/courses?q=${word}`);
  await pickPrice(page, "Paid");
  await expect(page).toHaveURL(/price=paid/);
  await expect(page.locator("main article")).toHaveCount(12);
  expect(await courseHrefs(page)).not.toContain(`/courses/${free.slug}`);

  // The filter is in the address, so a reload keeps it and its results.
  await page.reload();
  await expect(page).toHaveURL(/price=paid/);
  await expect(page.locator("main article")).toHaveCount(12);
  if (await page.getByRole("button", { name: /^Filters/ }).isVisible()) await expect(page.getByRole("button", { name: "Filters (1)" })).toBeVisible();
  else await expect(page.getByRole("button", { name: "Paid", exact: true })).toHaveAttribute("aria-pressed", "true");

  // Load more brings the 13th course and repeats none.
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.locator("main article")).toHaveCount(13);
  const hrefs = (await courseHrefs(page)) as string[];
  expect(new Set(hrefs).size).toBe(13);
  expect([...hrefs].sort()).toEqual(paid.map((c) => `/courses/${c.slug}`).sort());
  await expect(page.getByRole("button", { name: "Load more" })).toHaveCount(0);
});
