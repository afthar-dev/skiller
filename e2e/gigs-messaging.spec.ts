import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { apiMember, type ApiMember } from "./support/api";
import { apiCreator, ok } from "./support/creator";
import { activateGig, removeGigByModeration, seedGig, type SeededGig } from "./support/gigs";
import { urls } from "./support/ports";
import { png } from "./support/seed-course";
import { codeAfter, enterCode, expect, mailCount, newDevice, randomIp, signIn, test, trackToken, uniqueEmail } from "./support/test";

/** Every flow runs at both sizes (the config's two projects). The first flows in one project share one gig, in order; the projects run side by side. */
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(97 + (b % 26))).join("");
const viewportOf = (page: Page) => page.viewportSize() ?? { width: 1280, height: 800 };
const STREAM = "/v1/conversations/stream";

/** Counts the live-stream connections a page has opened (a response with headers means the server has the subscription). */
function watchStream(page: Page) {
  let opened = 0;
  page.on("response", (res) => {
    if (res.url().endsWith(STREAM) && res.ok()) opened++;
  });
  return {
    count: () => opened,
    /** Resolves once more connections than `after` have been opened. */
    async liveAfter(after = 0) {
      await expect.poll(() => opened, { timeout: 45_000, message: "the live stream is connected" }).toBeGreaterThan(after);
    },
  };
}

/** The sign-in page is open (the visitor was sent there): a brand-new member signs up and finishes onboarding, which returns them to `next`. */
async function signUpHere(page: Page, displayName: string) {
  await expect(page).toHaveURL(/\/sign-in/);
  const email = uniqueEmail();
  await page.getByLabel("Email address").fill(email);
  const before = await mailCount(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await enterCode(page, await codeAfter(email, before));
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Your name").fill(displayName);
  await page.getByLabel("Handle").fill(`e2e_${randomBytes(5).toString("hex")}`);
  await page.getByRole("button", { name: "Continue" }).click();
}

const threadLog = (page: Page) => page.getByRole("log", { name: "Messages" });
const conversationId = (page: Page) => page.url().split("/").pop()!;

/** A member who is already signed up opens the compose screen of a gig, as "Message seller" does, and sends the first message. Lands in the thread. */
async function startConversation(page: Page, buyer: ApiMember, gig: SeededGig, text: string): Promise<string> {
  await signIn(page, buyer.email, `/messages/new?gig=${gig.id}&slug=${gig.slug}`);
  await expect(page).toHaveURL(/\/messages\/new/);
  await page.getByLabel(/^Message to /).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
  await expect(threadLog(page).getByText(text, { exact: true })).toBeVisible();
  return conversationId(page);
}

const bubbles = (page: Page) => threadLog(page).getByRole("listitem");

let creator: ApiMember | undefined;
let gig: SeededGig | undefined;
const faq = { question: `Do you work with ${letters(6)} teams?`, answer: "Yes, remote teams are my favourite." };

test("a creator builds a gig with packages, gallery and FAQs and puts it live", async ({ page, playwright }) => {
  creator = await apiCreator(playwright, "Gig Seller");
  const word = `${String.fromCharCode(65 + (randomBytes(1)[0] % 26))}${letters(9)}`;
  const title = `${word} brand identity`;
  await signIn(page, creator.email, "/studio/gigs");
  await expect(page.getByRole("heading", { name: "Your gigs" })).toBeVisible();
  await page.getByRole("button", { name: "Create your first gig" }).click();

  const dialog = page.getByRole("dialog", { name: "Create a gig" });
  await dialog.getByLabel("Title", { exact: true }).fill(title);
  await dialog.getByLabel("Price in rupees").fill("1500");
  await dialog.getByRole("button", { name: "Create draft" }).click();
  await expect(page).toHaveURL(/\/studio\/gigs\/[0-9a-f-]{36}$/);
  const id = page.url().split("/").pop()!;
  type MyGig = { status: string; slug: string; description: string; tags: string[]; packages: { tier: string; pricePaise: string }[]; galleryAssetIds: string[]; faqs: { question: string; answer: string }[] };
  const mine = async () => (await (await ok(await creator!.call.get(`/v1/studio/gigs/${id}`), "my gig")).json()) as MyGig;

  // Not ready: going live is refused with the checklist of what is missing.
  await page.getByRole("tab", { name: "Publish" }).click();
  await page.getByRole("button", { name: "Put gig live" }).click();
  const reasons = page.getByRole("alert").filter({ hasText: "not ready yet" });
  await expect(reasons).toContainText("Describe what you offer");
  await expect(reasons).toContainText("Add a cover picture");

  // Details save when the field is left.
  await page.getByRole("tab", { name: "Details" }).click();
  await page.getByLabel("Description", { exact: true }).fill(`I design ${word} identities.\n\nLogos, colours and a small style guide.`);
  await page.getByLabel("Tags").fill("logo, branding");
  await page.getByLabel("Tags").blur();
  await expect.poll(async () => (await mine()).tags, { message: "tags saved" }).toEqual(["logo", "branding"]);
  expect((await mine()).description).toContain("style guide");

  // A second package.
  await page.getByRole("tab", { name: "Packages" }).click();
  await page.getByRole("button", { name: "Add Standard package" }).click();
  await page.getByLabel("Standard price in rupees").fill("3000");
  await page.getByLabel("Standard delivery in days").fill("5");
  await page.getByLabel("Standard features").fill("Logo file\nColour palette");
  await page.getByRole("button", { name: "Save packages" }).click();
  await expect.poll(async () => (await mine()).packages.map((p) => `${p.tier}:${p.pricePaise}`), { message: "both packages saved" }).toEqual(["BASIC:150000", "STANDARD:300000"]);

  // Pictures go up for real and attach once the worker has them READY.
  await page.getByRole("tab", { name: "Gallery" }).click();
  await page.getByLabel("Upload cover").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer: png() });
  await expect(page.getByRole("img", { name: "Current cover" })).toBeVisible({ timeout: 90_000 });
  await page.getByLabel("Add a gallery picture").setInputFiles({ name: "work.png", mimeType: "image/png", buffer: png() });
  await expect.poll(async () => (await mine()).galleryAssetIds.length, { timeout: 90_000, message: "gallery picture attached" }).toBe(1);
  await expect(page.getByRole("img", { name: "Gallery picture 1" })).toBeVisible();

  // FAQs.
  await page.getByRole("tab", { name: "FAQs" }).click();
  await page.getByRole("button", { name: "Add a question" }).click();
  await page.getByLabel("Question 1", { exact: true }).fill(faq.question);
  await page.getByLabel("Answer 1", { exact: true }).fill(faq.answer);
  await page.getByRole("button", { name: "Save questions" }).click();
  await expect.poll(async () => (await mine()).faqs, { message: "FAQ saved" }).toEqual([faq]);

  // Live.
  await page.getByRole("tab", { name: "Publish" }).click();
  await page.getByRole("button", { name: "Put gig live" }).click();
  await expect(page.getByText("This gig is live.")).toBeVisible();
  await expect(page.getByRole("link", { name: "View the gig page" })).toHaveAttribute("href", /\/gigs\/.+/);
  const live = await mine();
  expect(live.status).toBe("ACTIVE");
  gig = { id, slug: live.slug as string, title, word };
});

test("a visitor finds the gig in /gigs and opens its page", async ({ page }) => {
  const g = gig!;
  await page.goto("/gigs");
  await page.getByRole("searchbox", { name: "Search gigs" }).fill(g.word);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`q=${g.word}`));
  const card = page.getByRole("link", { name: g.title });
  await expect(card).toBeVisible();
  await card.click();

  await expect(page).toHaveURL(new RegExp(`/gigs/${g.slug}$`));
  await expect(page.getByRole("heading", { level: 1, name: g.title })).toBeVisible();
  await expect(page.getByText("By Gig Seller")).toBeVisible();
  await expect(page.getByText(/Starting at/)).toContainText("1,500");
  await expect(page.getByRole("heading", { name: "Packages" })).toBeVisible();
  await expect(page.getByText("Payments for gigs happen outside Skiller")).toBeVisible();
  await expect(page.getByText(faq.question)).toBeVisible();
  // The cover really loads from the media host.
  const cover = page.locator("article img").first();
  await cover.scrollIntoViewIfNeeded();
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth), { timeout: 20_000, message: "the cover picture loads" }).toBeGreaterThan(0);
});

test("a visitor signs in from Message seller, writes; the seller sees it live and replies; the buyer sees the reply live", async ({ page, browser }) => {
  const g = gig!;
  const seller = creator!;
  const first = `Hello, can you do a logo for my bakery? ${letters(6)}`;
  const reply = `Yes, I can. Tell me about the bakery. ${letters(6)}`;

  // The seller is already in their inbox, with the live stream up.
  const sellerDevice = await newDevice(browser, viewportOf(page));
  try {
    const sellerPage = await sellerDevice.newPage();
    const sellerStream = watchStream(sellerPage);
    await signIn(sellerPage, seller.email, "/messages");
    await sellerStream.liveAfter();
    await expect(sellerPage.getByText("No messages yet").first()).toBeVisible();

    // The visitor opens the gig, is sent to sign in, signs up, and comes back to the gig.
    const buyerStream = watchStream(page);
    await page.goto(`/gigs/${g.slug}`);
    await page.getByRole("link", { name: /Sign in to message the seller/ }).click();
    await signUpHere(page, "Buyer Bea");
    await expect(page).toHaveURL(new RegExp(`/gigs/${g.slug}$`));
    await page.getByRole("link", { name: "Message seller" }).click();
    await expect(page).toHaveURL(new RegExp(`/messages/new\\?gig=${g.id}&slug=${g.slug}`));
    await expect(page.getByText("Payments for gigs happen outside Skiller")).toBeVisible();
    await buyerStream.liveAfter();
    await page.getByLabel(/^Message to /).fill(first);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(threadLog(page).getByText(first, { exact: true })).toBeVisible();
    await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));

    // The seller sees it arrive without reloading.
    const row = sellerPage.getByRole("link", { name: new RegExp(first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) });
    await expect(row).toBeVisible({ timeout: 20_000 });
    await expect(row).toContainText("Buyer Bea");
    await row.click();
    await expect(sellerPage).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(threadLog(sellerPage).getByText(first, { exact: true })).toBeVisible();
    await expect(sellerPage.getByRole("region", { name: /^Conversation with / }).getByRole("link", { name: g.title })).toBeVisible();

    // The reply reaches the buyer live, once.
    await sellerPage.getByLabel("Message", { exact: true }).fill(reply);
    await sellerPage.getByRole("button", { name: "Send", exact: true }).click();
    await expect(threadLog(sellerPage).getByText(reply, { exact: true })).toBeVisible();
    await expect(threadLog(page).getByText(reply, { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(threadLog(page).getByText(reply, { exact: true })).toHaveCount(1);
    await expect(bubbles(page)).toHaveCount(2);
    expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept), "the buyer's page was not reloaded").toBe(true);
  } finally {
    await sellerDevice.close();
  }
});

test("after the stream is cut the thread catches up without lost or doubled messages", async ({ page, playwright }) => {
  const g = gig!;
  const seller = creator!;
  const buyer = await apiMember(playwright, "Cut Buyer");
  const token = trackToken(page);
  const stream = watchStream(page);

  // From here the browser cannot reopen the stream; a request for it fails at once.
  let blocked = false;
  await page.route(`**${STREAM}`, (route) => (blocked ? route.abort("connectionrefused") : route.continue()));

  const id = await startConversation(page, buyer, g, `Opening message ${letters(6)}`);
  await stream.liveAfter();
  const opened = stream.count();
  const sendAsSeller = async (body: string) => {
    const res = await ok(await seller.call.post(`/v1/conversations/${id}/messages`, { data: { body } }), "seller sends");
    return (await res.json()).id as string;
  };
  const live1 = `Live one ${letters(6)}`;
  await sendAsSeller(live1);
  await expect(threadLog(page).getByText(live1, { exact: true })).toBeVisible({ timeout: 15_000 });

  // Cut: the buyer's stream count goes over the per-user cap of 5, so the API ends the oldest, which is this page's, with a `replaced` event.
  // This tab then stays off (it does not fight the other streams for the slot) and the thread polls.
  blocked = true;
  const extra: AbortController[] = [];
  try {
    for (let i = 0; i < 5; i++) {
      const ac = new AbortController();
      extra.push(ac);
      const res = await fetch(`${urls.api}${STREAM}`, { headers: { authorization: `Bearer ${token()}`, accept: "text/event-stream", "x-forwarded-for": randomIp() }, signal: ac.signal });
      expect(res.status, "an extra stream opens").toBe(200);
    }
    await expect(page.getByText(/Live updates off/)).toBeVisible({ timeout: 30_000 }); // the page noticed
  } finally {
    extra.forEach((ac) => ac.abort());
  }

  // Two messages arrive while the page has no stream; the page finds them by asking for what came after the last one it has.
  const down1 = `Missed one ${letters(6)}`;
  const down2 = `Missed two ${letters(6)}`;
  await sendAsSeller(down1);
  await sendAsSeller(down2);
  await expect(threadLog(page).getByText(down1, { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(threadLog(page).getByText(down2, { exact: true })).toBeVisible();

  // The tab does not reconnect on its own after `replaced`; later messages keep arriving by polling, and nothing is added twice.
  blocked = false;
  const live2 = `Still arriving ${letters(6)}`;
  await sendAsSeller(live2);
  await expect(threadLog(page).getByText(live2, { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1_500);
  expect(stream.count(), "an evicted tab does not reopen its stream").toBe(opened);

  const served = (await (await ok(await buyer.call.get(`/v1/conversations/${id}/messages?limit=50`), "messages")).json()).items as { id: string; body: string }[];
  expect(served).toHaveLength(5);
  await expect(bubbles(page)).toHaveCount(served.length);
  for (const m of served) await expect(threadLog(page).getByText(m.body, { exact: true })).toHaveCount(1);
});

test("a buyer who was blocked meanwhile gets the neutral message and cannot write", async ({ page, playwright }) => {
  const g = gig!;
  const seller = creator!;
  const buyer = await apiMember(playwright, "Blocked Buyer");
  await startConversation(page, buyer, g, `Is the offer still open? ${letters(6)}`);

  expect((await seller.call.put(`/v1/blocks/${buyer.handle}`)).ok(), "the seller blocks the buyer").toBe(true);

  await page.getByLabel("Message", { exact: true }).fill("Hello? Are you there?");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  const notice = page.getByRole("status").filter({ hasText: "You can't message this person." });
  await expect(notice).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  // It never says why.
  await expect(page.getByText(/blocked|suspended|turned off/i)).toHaveCount(0);
  await expect(threadLog(page).getByText("Hello? Are you there?")).toHaveCount(0);
});

test("at the plan's limit of active gigs a sixth cannot go live until a slot is freed", async ({ page, playwright }) => {
  const seller = await apiCreator(playwright, "Busy Seller");
  const active: SeededGig[] = [];
  for (let i = 0; i < 5; i++) active.push(await seedGig(seller)); // the free plan allows 5 (one after another: each uploads a cover)
  const sixth = await seedGig(seller, { activate: false });

  const refused = await activateGig(seller, sixth.id);
  expect(refused.ok()).toBe(false);
  expect((await refused.json()).error?.code ?? (await refused.json()).code).toBe("ENTITLEMENT_LIMIT_REACHED");

  await signIn(page, seller.email, "/studio/gigs");
  await expect(page.getByText("5 of 5 active gigs on your plan")).toBeVisible();
  await page.goto(`/studio/gigs/${sixth.id}`);
  await page.getByRole("tab", { name: "Publish" }).click();
  await expect(page.getByText("Active gigs on your plan:")).toContainText("5 of 5");
  await expect(page.getByRole("alert").filter({ hasText: "no free slot" })).toBeVisible();
  await expect(page.getByRole("link", { name: "see plans" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Put gig live" })).toBeDisabled();

  // Pausing another gig frees a slot, and the sixth goes live.
  await page.goto(`/studio/gigs/${active[0].id}`);
  await page.getByRole("tab", { name: "Publish" }).click();
  await page.getByRole("button", { name: "Pause gig" }).click();
  await expect(page.getByRole("button", { name: "Resume gig" })).toBeVisible();

  await page.goto(`/studio/gigs/${sixth.id}`);
  await page.getByRole("tab", { name: "Publish" }).click();
  await expect(page.getByText("Active gigs on your plan:")).toContainText("4 of 5");
  await page.getByRole("button", { name: "Put gig live" }).click();
  await expect(page.getByText("This gig is live.")).toBeVisible();
});

test("notification preferences for messages are saved and stay saved", async ({ page }) => {
  await signIn(page, uniqueEmail(), "/settings/notifications");
  // A brand-new account lands in onboarding first; finish it and come back.
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Your name").fill("Pref Person");
  await page.getByLabel("Handle").fill(`e2e_${randomBytes(5).toString("hex")}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/settings\/notifications/);

  const inApp = page.getByRole("switch", { name: "New message in-app" });
  const email = page.getByRole("switch", { name: "New message email" });
  await expect(inApp).toBeVisible();
  const was = { inApp: await inApp.getAttribute("aria-checked"), email: await email.getAttribute("aria-checked") };
  const flip = (v: string | null) => (v === "true" ? "false" : "true");

  await email.click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(email).toHaveAttribute("aria-checked", flip(was.email));
  await inApp.click();
  await expect(inApp).toHaveAttribute("aria-checked", flip(was.inApp));
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("switch", { name: "New message email" })).toHaveAttribute("aria-checked", flip(was.email));
  await expect(page.getByRole("switch", { name: "New message in-app" })).toHaveAttribute("aria-checked", flip(was.inApp));
});

test("a gig a moderator removes is a real 404 and leaves the catalog; its seller sees it read-only", async ({ page, playwright, browser }) => {
  const seller = await apiCreator(playwright, "Removed Seller");
  const reporter = await apiMember(playwright, "Gig Reporter");
  const doomed = await seedGig(seller);

  // Live first, as the API sees it. (No page is opened yet: the web app keeps public pages for up to 60 s, and the catalog's links are
  // fetched ahead of a click, so a page seen now could still show the gig for a moment after the removal.)
  expect((await page.request.get(`${urls.api}/v1/gigs/${doomed.slug}`)).status()).toBe(200);
  expect((await (await page.request.get(`${urls.api}/v1/gigs?q=${doomed.word}`)).json()).items).toHaveLength(1);

  await removeGigByModeration(doomed.id, reporter);

  const response = await page.goto(`/gigs/${doomed.slug}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: doomed.title })).toHaveCount(0);
  await page.goto(`/gigs?q=${doomed.word}`);
  await expect(page.getByRole("link", { name: doomed.title })).toHaveCount(0);

  // The seller still sees it in Studio, read-only, with the state explained.
  const owner = await newDevice(browser, viewportOf(page));
  try {
    const sellerPage = await owner.newPage();
    await signIn(sellerPage, seller.email, `/studio/gigs/${doomed.id}`);
    await expect(sellerPage.getByText("Removed by moderation")).toBeVisible();
    await expect(sellerPage.getByLabel("Title", { exact: true })).toBeDisabled();
  } finally {
    await owner.close();
  }
});
