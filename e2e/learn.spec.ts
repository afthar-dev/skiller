import type { Page } from "@playwright/test";
import { signInWithoutName, signUpTo } from "./support/learner";
import { QUIZ, seedPublishedCourse, type SeededCourse } from "./support/seed-course";
import { expect, newDevice, test } from "./support/test";

/** Enrols the signed-in member in a free course through the course page and opens its first lesson. */
async function enrolAndStart(page: Page, course: SeededCourse) {
  await page.goto(`/courses/${course.slug}`);
  await page.getByRole("button", { name: "Enrol free" }).click();
  await expect(page.getByRole("heading", { name: "You are in" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Start the first lesson" }).click();
  await expect(page).toHaveURL(new RegExp(`/lessons/${course.lessons[0].id}`));
}

test("learner reads an article, passes the quiz, names and verifies the certificate signed out", async ({ page, browser }) => {
  const course = await seedPublishedCourse({ price: "0", lessons: ["article", "quiz"] });
  // They skip choosing a name, so the certificate waits for one.
  await signInWithoutName(page, `/courses/${course.slug}`);
  await enrolAndStart(page, course);

  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();
  await expect(page.getByText("This is the text of Reading 1.")).toBeVisible();
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: /Next lesson: Quiz 2/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Quiz 2" })).toBeVisible();
  await expect(page.getByText(QUIZ.question)).toBeVisible();

  await page.getByLabel(QUIZ.right).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText("You passed")).toBeVisible();

  // The certificate is waiting for a name.
  await expect(async () => {
    await page.goto("/settings/certificates");
    await expect(page.getByText("Needs your name")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await page.getByRole("button", { name: "Add your name" }).click();
  await page.getByLabel("Your full name").fill("Asha Verma");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Is this name right?" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, use this name" }).click();
  await expect(page.getByText("Valid", { exact: true })).toBeVisible();
  await expect(page.getByText("Issued to Asha Verma")).toBeVisible();

  // Anyone can check it, with no account.
  const href = await page.getByRole("link", { name: "Public page" }).getAttribute("href");
  expect(href).toMatch(/^\/certificates\/[A-Za-z0-9-]+$/);
  const visitor = await newDevice(browser, page.viewportSize() ?? { width: 1280, height: 800 });
  const verify = await visitor.newPage();
  await verify.goto(href as string);
  await expect(verify.getByRole("heading", { level: 1, name: "This certificate is valid" })).toBeVisible();
  await expect(verify.getByText("Asha Verma")).toBeVisible();
  await expect(verify.getByText(course.title)).toBeVisible();
  await visitor.close();
});

test("a wrong quiz answer does not pass, and the next try has to wait", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "0", lessons: ["quiz"] });
  await signUpTo(page, `/courses/${course.slug}`);
  await enrolAndStart(page, course);

  await page.getByLabel(QUIZ.wrong).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByText("Not passed yet")).toBeVisible();
  await expect(page.getByText("Your score: 0%")).toBeVisible();

  // The API makes a learner wait a minute between tries, and the page says so instead of failing silently.
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByLabel(QUIZ.right).check();
  await page.getByRole("button", { name: "Submit answers" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /wait/i })).toBeVisible();
  await expect(page.getByText("You passed")).toHaveCount(0);
});

test("article Markdown renders below the page heading, with links that open safely", async ({ page }) => {
  // The API refuses raw html and unsafe links when the author saves, so what reaches a learner is already clean; the page still must not
  // add a second h1 for the author's "#", and must open outside links without handing over the page.
  const articleBody = ["# Author title", "", "Some **text** and a [safe link](https://example.com/page).", "", "## Sub heading"].join("\n");
  const course = await seedPublishedCourse({ price: "0", lessons: ["article"], articleBody });
  await signUpTo(page, `/courses/${course.slug}`);
  await enrolAndStart(page, course);

  const article = page.locator("main article");
  await expect(article.getByRole("heading", { level: 2, name: "Author title" })).toBeVisible();
  await expect(article.getByRole("heading", { level: 3, name: "Sub heading" })).toBeVisible();
  await expect(page.locator("main h1")).toHaveCount(1);
  const safe = article.getByRole("link", { name: "safe link" });
  await expect(safe).toHaveAttribute("href", "https://example.com/page");
  await expect(safe).toHaveAttribute("target", "_blank");
  await expect(safe).toHaveAttribute("rel", /noopener/);
});

test("review and Q&A post as plain text", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "0", lessons: ["article"] });
  await signUpTo(page, `/courses/${course.slug}`, "Plain Text Fan");
  await enrolAndStart(page, course);

  const markup = `<b>bold</b> <img src=x onerror="window.__pwned=1"> **stars** [click](javascript:window.__pwned=2)`;

  // The question under the lesson.
  await page.getByLabel("Ask a question").fill(markup);
  await page.getByRole("button", { name: "Post question" }).click();
  await expect(page.getByRole("list").getByText(markup)).toBeVisible();

  // The review on the course page.
  await page.goto(`/courses/${course.slug}`);
  await page.getByRole("radio", { name: "5 stars" }).check({ force: true });
  await page.getByLabel("Your review (optional)").fill(markup);
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByText("Thanks, your review is saved")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("list").getByText(markup)).toBeVisible();

  // Nothing in it became markup, and nothing ran.
  await expect(page.locator("main b, article b, li b")).toHaveCount(0);
  await expect(page.locator("li img[src='x'], li a[href^='javascript']")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
});
