import { randomBytes } from "node:crypto";
import type { Browser, Locator, Page } from "@playwright/test";
import { apiCreator, ok } from "./support/creator";
import type { ApiMember } from "./support/api";
import { endReelDay, fillReelDay, flushReelViews } from "./support/db";
import { reelVideo } from "./support/reel-video";
import { seedPublishedCourse } from "./support/seed-course";
import { signUpTo } from "./support/learner";
import { expect, newDevice, signIn, test } from "./support/test";

/** Every flow runs at both sizes (the config's two projects). The flows in one project share one posted reel, in order; the projects run side by side. */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(97 + (b % 26))).join("");

type Poster = { creator: ApiMember; caption: string; tag: string; reelId: string; courseTitle: string };

/** Starts on the new reel page (sign in with it as `next`). Posts a reel in the Studio the way a creator does: upload the generated video, caption, link a course, Post. Returns the new reel's id. */
async function postInStudio(page: Page, caption: string, courseTitle?: string): Promise<string> {
  // Signed in with next=/studio/reels/new: wait for it to land (a second navigation while the session is being restored loses the new cookie).
  await expect(page).toHaveURL(/[/]studio[/]reels[/]new/);
  await page.getByLabel("Video").setInputFiles(reelVideo());
  await expect(page.getByRole("status").filter({ hasText: /Video (uploaded|ready)/ })).toBeVisible({ timeout: 90_000 });
  await page.getByLabel("Caption").fill(caption);
  if (courseTitle) await page.getByLabel(/Link to a course or gig/).selectOption({ label: courseTitle });
  await page.getByRole("button", { name: "Post reel" }).click();
  await expect(page).toHaveURL(/\/studio\/reels\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop()!;
}

/** The list in the Studio shows the reel as Published once the worker has really transcoded the video. */
async function expectPublishedInStudio(page: Page, caption: string) {
  await page.goto("/studio/reels");
  const row = page.getByRole("listitem").filter({ hasText: caption });
  await expect(row.getByText("Published", { exact: true })).toBeVisible({ timeout: 150_000 });
}

/**
 * Opens the For you feed and swipes down (the Down key, one reel at a time, which is what pages in more) until the reel is in the list,
 * then brings it to the screen. Other tests' reels share the feed, so there can be several before it.
 */
async function bringToScreen(page: Page, reelId: string): Promise<Locator> {
  await page.goto("/reels");
  const slide = page.locator(`article[data-reel-id="${reelId}"]`);
  await expect(page.getByRole("feed")).toBeVisible();
  await expect(page.locator("article[data-reel-id]").first()).toBeVisible();
  for (let i = 0; i < 80 && (await slide.count()) === 0; i++) {
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(250);
  }
  await expect(slide, "the reel is in the For you feed").toHaveCount(1);
  await slide.evaluate((el) => el.scrollIntoView({ block: "start" }));
  // After all that swiping exactly the reel on screen may be playing: the ones passed are paused and released.
  await expect.poll(() => page.evaluate(() => Array.from(document.querySelectorAll("video")).filter((v) => !v.paused).length), { message: "at most one video plays" }).toBeLessThanOrEqual(1);
  return slide;
}

async function viewerOn(browser: Browser, page: Page, next: string) {
  const context = await newDevice(browser, page.viewportSize() ?? { width: 1280, height: 800 });
  const viewer = await context.newPage();
  await signUpTo(viewer, next, "Viewer Vee");
  return { context, viewer };
}

let shared: Poster | undefined;

test("a creator posts a reel linked to a course and it goes live through the real transcode", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Reel Creator");
  const course = await seedPublishedCourse({ creator, price: "0", lessons: ["article"] });
  const tag = `e2e${letters(8)}`;
  const caption = `Fresh from the studio #${tag}`;
  await signIn(page, creator.email, "/studio/reels/new");
  const reelId = await postInStudio(page, caption, course.title);
  await expectPublishedInStudio(page, caption);
  shared = { creator, caption, tag, reelId, courseTitle: course.title };
});

test("a viewer finds it in For you, watches, likes, saves, comments and replies; the creator deletes the comment and is notified", async ({ page, browser }) => {
  const s = shared!;
  const { context, viewer } = await viewerOn(browser, page, "/reels");
  try {
    const slide = await bringToScreen(viewer, s.reelId);
    await expect(slide.getByText(s.caption.split(" #")[0])).toBeVisible();
    await expect(slide.getByRole("link", { name: new RegExp(s.courseTitle) })).toBeVisible();

    // Watching: the video really plays (muted autoplay), and after 3 s the view beacon goes out.
    const video = slide.locator("video");
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 30_000, message: "the video plays" }).toBeGreaterThan(3.2);
    await viewer.waitForTimeout(500);
    flushReelViews();
    await expect
      .poll(async () => ((await (await s.creator.call.get(`/v1/reels/${s.reelId}`)).json()) as { counts: { views: number } }).counts.views, { timeout: 60_000, message: "the view is counted after the flush" })
      .toBeGreaterThanOrEqual(1);

    await slide.getByRole("button", { name: /^Like, 0 likes$/ }).click();
    await expect(slide.getByRole("button", { name: /^Unlike, 1 likes$/ })).toBeVisible();
    await slide.getByRole("button", { name: /^Save, 0 saves$/ }).click();
    await expect(slide.getByRole("button", { name: /^Remove from saved, 1 saves$/ })).toBeVisible();

    await slide.getByRole("button", { name: /^Comments, 0$/ }).click();
    const sheet = viewer.getByRole("dialog", { name: /Comments/ });
    await sheet.getByLabel("Add a comment").fill("Great reel, thanks");
    await sheet.getByRole("button", { name: "Post", exact: true }).click();
    const comment = sheet.getByRole("listitem").filter({ hasText: "Great reel, thanks" });
    await expect(comment).toBeVisible();
    await comment.getByRole("button", { name: /^Reply to / }).click();
    await sheet.getByRole("textbox", { name: /^Reply to @/ }).fill("Replying to myself");
    await sheet.getByRole("button", { name: "Reply", exact: true }).click();
    await expect(sheet.getByText("Replying to myself")).toBeVisible();
    await viewer.keyboard.press("Escape");

    // The saved reel is in Settings > Saved.
    await viewer.goto("/settings/saved");
    await expect(viewer.locator(`a[href="/reels/${s.reelId}"]`)).toBeVisible();

    // The creator deletes the comment on their own reel.
    const owner = await newDevice(browser, page.viewportSize() ?? { width: 1280, height: 800 });
    try {
      const creatorPage = await owner.newPage();
      await signIn(creatorPage, s.creator.email, "/notifications");
      // The notification bell: a like and a comment (a deleted comment's notification is hidden, so look before deleting).
      await expect(creatorPage.getByText("Your reel is getting likes")).toBeVisible();
      await expect(creatorPage.getByText("New comment on your reel")).toBeVisible();

      await creatorPage.goto(`/reels/${s.reelId}`);
      const mine = creatorPage.locator(`article[data-reel-id="${s.reelId}"]`);
      await expect(mine).toBeVisible();
      await mine.getByRole("button", { name: /^Comments, / }).click();
      const panel = creatorPage.getByRole("dialog", { name: /Comments/ });
      const target = panel.getByRole("listitem").filter({ hasText: "Great reel, thanks" });
      await expect(target).toBeVisible();
      await target.getByRole("button", { name: /^Delete comment by / }).first().click();
      await target.getByRole("button", { name: "Yes, delete" }).first().click();
      await expect(panel.getByText("Great reel, thanks")).toHaveCount(0);
      await creatorPage.keyboard.press("Escape");
    } finally {
      await owner.close();
    }
  } finally {
    await context.close();
  }
});

test("the hashtag page lists the reel", async ({ page }) => {
  const s = shared!;
  await page.goto(`/hashtags/${s.tag}`);
  await expect(page.getByRole("heading", { name: new RegExp(`#${s.tag}`, "i") })).toBeVisible();
  await expect(page.locator(`a[href="/reels/${s.reelId}"]`)).toBeVisible();
});

test("a viewer reports a reel, then blocks its creator and the reel vanishes", async ({ page, browser }) => {
  const s = shared!;
  const { context, viewer } = await viewerOn(browser, page, "/reels");
  try {
    const slide = await bringToScreen(viewer, s.reelId);
    await slide.getByRole("button", { name: "More about this reel" }).click();
    await viewer.getByRole("menuitem", { name: "Report reel" }).click();
    const dialog = viewer.getByRole("dialog"); // its title changes once the report is sent
    await dialog.getByLabel("Spam or misleading").check();
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByText("Thanks for telling us")).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();

    await slide.getByRole("button", { name: "More about this reel" }).click();
    await viewer.getByRole("menuitem", { name: new RegExp(`Block @${s.creator.handle}`) }).click();
    const blocked = viewer.waitForResponse((r) => r.url().includes("/v1/blocks/") && r.request().method() === "PUT");
    await viewer.getByRole("dialog").getByRole("button", { name: "Block", exact: true }).click();
    expect((await blocked).ok(), "the block is saved").toBe(true);
    await expect(viewer.locator(`article[data-reel-id="${s.reelId}"]`)).toHaveCount(0);

    // After a reload it does not come back, in the feed or on the hashtag page.
    await viewer.goto(`/hashtags/${s.tag}`);
    await expect(viewer.getByText(/No reels yet/)).toBeVisible(); // the list has loaded (it was the only reel with this tag) and does not hold the blocked creator's reel
    await expect(viewer.locator(`a[href="/reels/${s.reelId}"]`)).toHaveCount(0);
    await viewer.goto("/reels");
    // The feed has loaded: it lists reels, or (when this creator's was the only one) says there are none.
    await expect(viewer.getByRole("feed").or(viewer.getByText("No reels yet"))).toBeVisible();
    await viewer.waitForTimeout(1_500);
    await expect(viewer.locator(`article[data-reel-id="${s.reelId}"]`)).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("at the daily limit the reel is held, and it can be published when the day has passed", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Limit Creator");
  fillReelDay(creator.id, 3); // the free plan allows 3 a day
  const caption = `Held for tomorrow ${letters(8)}`;
  await signIn(page, creator.email, "/studio/reels/new");
  await postInStudio(page, caption);
  await page.goto("/studio/reels");
  const row = page.getByRole("listitem").filter({ hasText: caption });
  await expect(row.getByText("Held by daily limit", { exact: true })).toBeVisible({ timeout: 150_000 });

  // Still the same day: the button is refused with a clear message, and the reel stays.
  await row.getByRole("button", { name: "Publish now" }).click();
  await expect(row.getByRole("alert")).toContainText(/daily reel limit/i);
  await expect(row.getByText("Held by daily limit", { exact: true })).toBeVisible();

  endReelDay(creator.id);
  await row.getByRole("button", { name: "Publish now" }).click();
  await expect(row.getByText("Published", { exact: true })).toBeVisible();
  await ok(await creator.call.get("/v1/studio/reels"), "my reels");
});
