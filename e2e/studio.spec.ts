import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Page } from "@playwright/test";
import { withAdmin } from "./support/admin";
import { apiCreator, ok } from "./support/creator";
import { fakeCheckout } from "./support/fake-checkout";
import { signUpTo } from "./support/learner";
import { ports, urls } from "./support/ports";
import { png, seedPublishedCourse } from "./support/seed-course";
import { expect, newDevice, newMember, signIn, test, trackToken } from "./support/test";

const key = () => randomBytes(8).toString("hex");

/** A big file with a stable name, size and modified time (sessionStorage remembers an upload by those), made once per run. */
function bigFile(megabytes: number): string {
  const dir = resolve(__dirname, "../test-results/files");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, `lesson-${megabytes}mb.mp4`);
  writeFileSync(file, randomBytes(megabytes * 1024 * 1024));
  return file;
}

function pngFile(name: string): string {
  const dir = resolve(__dirname, "../test-results/files");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, name);
  writeFileSync(file, png());
  return file;
}

/** A draft course with one video lesson, made through the API for the creator who then uploads into it in the browser. */
async function draftWithVideoLesson(creator: Awaited<ReturnType<typeof apiCreator>>) {
  const call = creator.call;
  const categories = await (await ok(await call.get("/v1/categories"), "categories")).json();
  const categoryId = (categories.items ?? categories)[0].id as string;
  const course = await (
    await ok(
      await call.post("/v1/studio/courses", {
        data: { title: `Upload course ${key()}`, description: "A course to upload into.", categoryId, language: "en", level: "BEGINNER", pricePaise: "0" },
        headers: { "idempotency-key": key() },
      }),
      "create course",
    )
  ).json();
  const section = await (await ok(await call.post(`/v1/studio/courses/${course.id}/sections`, { data: { title: "Videos" } }), "add section")).json();
  await ok(await call.post(`/v1/studio/courses/${course.id}/lessons`, { data: { sectionId: section.id, title: "Big video", type: "VIDEO", isFreePreview: false, isRequired: true } }), "add lesson");
  return course.id as string;
}

/** On the curriculum page already: opens the lesson's editor. */
async function openLessonEditor(page: Page, lesson: string) {
  await page.getByRole("listitem", { name: `Lesson ${lesson}` }).getByRole("button", { name: "Edit" }).click();
}

const storedUploads = (page: Page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith("skiller.upload."))
      .map((k) => JSON.parse(sessionStorage.getItem(k)!) as { assetId: string; partCount: number; parts: Record<string, string> }),
  );

test("an interrupted upload resumes after a reload and sends only the parts that are missing", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Upload Creator");
  const courseId = await draftWithVideoLesson(creator);
  await signIn(page, creator.email, `/studio/courses/${courseId}/curriculum`);
  await openLessonEditor(page, "Big video");

  // Storage takes the first two parts, then the connection to it dies.
  let allowed = 2;
  const minio = `http://localhost:${ports.minio}/**`;
  await page.route(minio, (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    return allowed-- > 0 ? route.continue() : route.abort();
  });
  const file = bigFile(45);
  await page.getByLabel("Upload video").setInputFiles(file);
  await expect.poll(async () => Object.keys((await storedUploads(page))[0]?.parts ?? {}).length, { timeout: 30_000 }).toBe(2);
  const [stored] = await storedUploads(page);
  expect(stored.partCount).toBeGreaterThan(2);

  await page.unroute(minio);
  await page.reload();
  await page.getByRole("listitem", { name: "Lesson Big video" }).getByRole("button", { name: "Edit" }).click();
  const resumed: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "PUT" && req.url().startsWith(`http://localhost:${ports.minio}`)) resumed.push(req.url());
  });
  await page.getByLabel("Upload video").setInputFiles(file);
  await expect(page.getByText(/Processing your file/)).toBeVisible({ timeout: 60_000 });
  // Only what was missing went up again: none of the parts storage already had, and not all of them.
  const sentParts = resumed.map((url) => new URL(url).searchParams.get("partNumber"));
  expect(sentParts.length).toBeGreaterThan(0);
  expect(sentParts.length).toBeLessThan(stored.partCount);
  for (const part of Object.keys(stored.parts)) expect(sentParts).not.toContain(part);
  expect(new Set(sentParts).size).toBe(sentParts.length);
  await creator.call.dispose();
});

test("cancelling an upload drops it on the server", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Cancel Creator");
  const courseId = await draftWithVideoLesson(creator);
  await signIn(page, creator.email, `/studio/courses/${courseId}/curriculum`);
  await openLessonEditor(page, "Big video");

  // Storage never answers, so the upload stays in flight.
  const minio = `http://localhost:${ports.minio}/**`;
  await page.route(minio, (route) => (route.request().method() === "PUT" ? undefined : route.continue()));
  await page.getByLabel("Upload video").setInputFiles(bigFile(25));
  const dropped = page.waitForResponse((res) => res.request().method() === "DELETE" && /\/v1\/media\/uploads\//.test(res.url()));
  await expect(page.getByRole("progressbar", { name: "Upload progress" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect((await dropped).status()).toBe(204);
  await expect(page.getByLabel("Upload video")).toBeVisible();
  await page.unroute(minio);
  await creator.call.dispose();
});

test("a creator builds an article and quiz course in the studio, an admin approves it, a learner buys it, and the creator sees the pending earnings", async ({ page, browser, playwright, viewport }) => {
  const creator = await apiCreator(playwright, "Studio Creator");
  const token = trackToken(page);
  const title = `Studio course ${key()}`;
  await signIn(page, creator.email, "/studio");
  await expect(page.getByRole("heading", { name: "Your courses" })).toBeVisible();

  await page.getByRole("button", { name: "Create your first course" }).click();
  const dialog = page.getByRole("dialog", { name: "Create a course" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/studio\/courses\/[^/]+\/details/);
  const courseId = /\/studio\/courses\/([^/]+)\//.exec(page.url())![1];

  // Details: a description and a thumbnail.
  await page.getByLabel("Description").fill("Learn the studio step by step.\n\nA plain description.");
  await page.getByLabel("Description").blur();
  await expect(page.getByText("Saved").first()).toBeVisible();
  await page.getByLabel("Upload thumbnail").setInputFiles(pngFile("thumb.png"));
  // The engine attaches the thumbnail when it is READY; the page then shows it.
  await expect(page.getByAltText("Current thumbnail")).toBeVisible({ timeout: 60_000 });

  // Curriculum: a section with an article and a quiz.
  await page.getByRole("link", { name: "Curriculum" }).click();
  await page.getByLabel("New section").fill("Basics");
  await page.getByRole("button", { name: "Add section" }).click();
  await expect(page.getByRole("listitem", { name: "Section Basics" })).toBeVisible();
  await page.getByLabel("New lesson").fill("Read me");
  await page.getByLabel("Type").selectOption("ARTICLE");
  await page.getByRole("button", { name: "Add lesson" }).click();
  const article = page.getByRole("listitem", { name: "Lesson Read me" });
  await expect(article).toBeVisible();
  await page.getByLabel("New lesson").fill("Check");
  await page.getByLabel("Type").selectOption("QUIZ");
  await page.getByRole("button", { name: "Add lesson" }).click();
  const quiz = page.getByRole("listitem", { name: "Lesson Check" });
  await expect(quiz).toBeVisible();

  await article.getByRole("button", { name: "Edit" }).click();
  await article.getByLabel("Article").fill("# Welcome\n\nThis is the **text** of the lesson.");
  await article.getByLabel("Article").blur();
  await expect(article.getByText("Saved")).toBeVisible();

  await quiz.getByRole("button", { name: "Edit" }).click();
  await quiz.getByRole("button", { name: "Add question" }).click();
  await quiz.getByLabel("Question 1", { exact: true }).fill("Capital of France?");
  await quiz.getByLabel("Option 1 of question 1", { exact: true }).fill("Paris");
  await quiz.getByLabel("Option 2 of question 1", { exact: true }).fill("Berlin");
  await quiz.getByLabel("Option 1 of question 1 is correct").check();
  await quiz.getByRole("button", { name: "Save quiz" }).click();
  await expect(quiz.getByText("Quiz saved")).toBeVisible();

  // Price and send for review.
  await page.getByRole("link", { name: "Pricing" }).click();
  await page.getByLabel("Price in rupees").fill("2000");
  await page.getByRole("button", { name: "Save price" }).click();
  await expect(page.getByText("Price saved")).toBeVisible();
  await page.getByRole("link", { name: "Publish" }).click();
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("In review").first()).toBeVisible();

  await withAdmin(async (admin) => {
    await ok(await admin.post(`/v1/admin/courses/${courseId}/approve`), "approve course");
  });
  const detail = await (await ok(await page.request.get(`${urls.api}/v1/studio/courses/${courseId}`, { headers: { authorization: `Bearer ${token()}` } }), "course")).json();
  expect(detail.slug).toBeTruthy();

  // A learner buys it.
  const learnerContext = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const learner = await learnerContext.newPage();
  await fakeCheckout(learner);
  await signUpTo(learner, `/courses/${detail.slug}`);
  await learner.getByRole("button", { name: "Buy course" }).click();
  await learner.getByRole("button", { name: /^Pay/ }).click();
  await expect(learner.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });
  await learnerContext.close();

  // The creator's share shows as pending.
  await page.goto("/studio/earnings");
  const pending = page.getByRole("group", { name: "Pending" });
  await expect(async () => {
    await page.reload();
    await expect(pending).toBeVisible();
    await expect(pending).not.toContainText("₹0");
  }).toPass({ timeout: 45_000 });
  await creator.call.dispose();
});

test("a course in review is read-only in the studio", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Review Creator");
  const course = await seedPublishedCourse({ price: "10000", lessons: ["article"], creator, stopAtReview: true });
  await signIn(page, creator.email, `/studio/courses/${course.id}/details`);
  await expect(page.getByText(/in review, so it is read-only/i)).toBeVisible();
  await expect(page.getByLabel("Title", { exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Curriculum" }).click();
  await expect(page.getByRole("button", { name: "Add section" })).toHaveCount(0);
  await creator.call.dispose();
});

test("an avatar upload shows on the public profile", async ({ page, browser }) => {
  const { handle } = await newMember(page, "Avatar Person");
  await page.goto("/settings/profile");
  await page.getByLabel("Upload avatar").setInputFiles(pngFile("avatar.png"));
  // Once the avatar is attached, the field offers to replace it.
  await expect(page.getByLabel("Replace avatar")).toBeVisible({ timeout: 60_000 });

  // A visitor sees the picture from the media host on the profile.
  const visitor = await browser.newContext();
  const guest = await visitor.newPage();
  await guest.goto(`/u/${handle}`);
  await expect(guest.locator(`img[src*="skiller-public"]`).first()).toBeVisible({ timeout: 20_000 });
  await visitor.close();
});
