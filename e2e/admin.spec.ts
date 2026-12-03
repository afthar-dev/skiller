import { randomBytes } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { answerStepUp, apiCreator, ok, randomPan } from "./support/creator";
import { ageOrder, endPayoutPause, fillReelDay, sql } from "./support/db";
import { apiMember } from "./support/api";
import { mailTo } from "./support/mail";
import { urls } from "./support/ports";
import { seedPublishedCourse } from "./support/seed-course";
import { apiStepUp, asToken, buyCourse, idempotencyKey, staffMember } from "./support/staff";
import { codeAfter, enterCode, expect, mailCount, newDevice, quietNetwork, randomIp, signIn, test, trackToken } from "./support/test";
import { withAdmin } from "./support/admin";

// Staff here are members made for the test and given roles; the seeded super admin only makes the grants (its one mailbox is shared).
// Every flow runs at both sizes (the config's two projects).
const hex = (n = 4) => randomBytes(n).toString("hex");

const adminNav = (page: Page) => page.getByRole("navigation", { name: "Admin" });

/** The page is the admin area, with its menu shown (the menu is the sign that the permissions arrived). */
async function openAdmin(page: Page, email: string, path: string, heading: string | RegExp) {
  await signIn(page, email, path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

/** Clicks a button of a queue that pages by cursor: other tests' rows may come first, so it follows "Next page" until the button shows. */
async function findOnPages(page: Page, pagesLabel: string, find: () => Locator): Promise<Locator> {
  const pager = page.getByRole("navigation", { name: pagesLabel });
  for (let i = 0; i < 20; i++) {
    await expect(pager).toBeAttached();
    const target = find();
    if (await target.isVisible()) return target;
    const next = pager.getByRole("button", { name: "Next page" });
    if (!(await next.isVisible())) break;
    await next.click();
    await page.waitForTimeout(300);
  }
  throw new Error("The row is not on any page of the list");
}

test("a moderator upholds a report on a reel and the reel is gone", async ({ page, playwright }) => {
  test.setTimeout(150_000);
  const creator = await apiCreator(playwright, "Reported Reeler");
  // A published reel without a real upload: this flow is about the decision, and the transcode has its own test (reels.spec).
  fillReelDay(creator.id, 1);
  const reelId = sql(`SELECT id FROM reels WHERE "creatorId" = '${creator.id}' LIMIT 1`);
  expect(reelId).toMatch(/^[0-9a-f-]{36}$/);
  const reporter = await apiMember(playwright, "Reel Reporter");
  const reported = await reporter.call.post("/v1/reports", { data: { targetType: "REEL", targetId: reelId, reason: "SPAM" } });
  expect(reported.status(), await reported.text()).toBe(201);
  const anon = await playwright.request.newContext({ baseURL: urls.api, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  expect((await anon.get(`/v1/reels/${reelId}`)).status()).toBe(200);

  const moderator = await staffMember(playwright, "Mo Derator", ["moderator"]);
  await openAdmin(page, moderator.email, "/admin/moderation", "Moderation");
  // A moderator's menu has what moderators do and nothing of money or roles.
  await expect(adminNav(page).getByRole("link", { name: "Course review" })).toBeVisible();
  await expect(adminNav(page).getByRole("link", { name: "Finance" })).toHaveCount(0);
  await expect(adminNav(page).getByRole("link", { name: "Roles" })).toHaveCount(0);

  const uphold = await findOnPages(page, "Reported content pages", () => page.getByRole("button", { name: `Uphold reports on Reel ${reelId}` }));
  await uphold.click();
  const dialog = page.getByRole("dialog", { name: "Uphold these reports?" });
  await dialog.getByLabel("Note").fill("e2e: spam");
  await dialog.getByRole("button", { name: "Uphold", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Reports upheld." })).toBeVisible();

  // Gone for everyone: the API says 404, the reel page is the not-found page, and the queue no longer holds it.
  await expect.poll(async () => (await anon.get(`/v1/reels/${reelId}`)).status()).toBe(404);
  // The reel page is the reel player: for a removed reel it says so (the page itself answers 200).
  await page.goto(`/reels/${reelId}`);
  await expect(page.getByText("This reel is no longer available")).toBeVisible();
  await page.goto("/admin/moderation");
  await expect(page.getByRole("heading", { level: 1, name: "Moderation" })).toBeVisible();
  // The list has loaded: either more rows (a pager) or the empty state.
  await expect(page.getByRole("navigation", { name: "Reported content pages" }).or(page.getByText("The queue is empty"))).toBeAttached();
  await expect(page.getByRole("button", { name: `Uphold reports on Reel ${reelId}` })).toHaveCount(0);
  await anon.dispose();
  await creator.call.dispose();
  await reporter.call.dispose();
});

test("an admin approves a submitted course and it goes public", async ({ page, playwright }) => {
  const course = await seedPublishedCourse({ price: "0", lessons: ["article"], stopAtReview: true });
  const anon = await playwright.request.newContext({ baseURL: urls.api, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  // Waiting for review: not public, not in the catalog.
  expect((await anon.get(`/v1/courses/${course.slug}`)).status()).toBe(404);

  const admin = await staffMember(playwright, "Ada Admin", ["super_admin"]);
  await openAdmin(page, admin.email, "/admin/courses/review", "Course review");
  const finder = page.getByRole("search", { name: "Open a course by its address" });
  await finder.getByLabel("Course address").fill(course.slug);
  await finder.getByRole("button", { name: "Open", exact: true }).click();
  const preview = page.getByRole("region", { name: `Preview of ${course.title}` });
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: course.lessons[0].title }).click();
  await expect(preview.getByRole("heading", { name: `${course.lessons[0].title} heading` })).toBeVisible();
  await preview.getByRole("button", { name: "Approve", exact: true }).click();
  await page.getByRole("dialog", { name: "Approve this course?" }).getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Course approved." })).toBeVisible();

  await expect.poll(async () => (await anon.get(`/v1/courses/${course.slug}`)).status()).toBe(200);
  await page.goto(`/courses/${course.slug}`);
  await expect(page.getByRole("heading", { level: 1, name: course.title })).toBeVisible();
  await anon.dispose();
  await admin.call.dispose();
});

test("finance approves a refund and a payout, each confirmed with a step-up; a second finance member marks the manual payout paid", async ({ page, browser, playwright, viewport }) => {
  test.setTimeout(300_000);
  const size = viewport ?? { width: 1280, height: 800 };
  const creator = await apiCreator(playwright, "Payout Creator");
  const course = await seedPublishedCourse({ price: "200000", lessons: ["article"], creator });

  // Two sales. The learner of the first asks for the money back.
  const refunded = await buyCourse(browser, size, course.slug);
  const asked = await refunded.call.post(`/v1/orders/${refunded.orderId}/refund-requests`, { data: { reason: "e2e: changed my mind" }, headers: { "idempotency-key": idempotencyKey() } });
  expect(asked.status(), await asked.text()).toBe(201);
  const refundId = (await asked.json()).id as string;
  // The second sale is old enough to be released to the creator, who withdraws part of it.
  const sold = await buyCourse(browser, size, course.slug);
  ageOrder(sold.orderId);
  await apiStepUp(creator);
  // Payouts are MANUAL by default: the account is stored for finance, not set up at RazorpayX.
  const accountNumber = `5010${randomBytes(4).readUInt32BE().toString().padStart(10, "0")}`;
  await ok(
    await creator.call.put("/v1/wallet/payout-account", {
      data: { type: "BANK", bank: { ifsc: "HDFC0001234", accountNumber, holderName: "Payout Creator" }, pan: randomPan() },
    }),
    "payout account",
  );
  await expect
    .poll(async () => (await (await creator.call.get("/v1/wallet/payout-account")).json()).account?.status, { timeout: 60_000, message: "the account is verified" })
    .toBe("VERIFIED");
  endPayoutPause(creator.id);
  await expect
    .poll(async () => Number((await (await creator.call.get("/v1/wallet/me")).json()).balances.available) >= 50000, { timeout: 60_000, message: "the sale is released" })
    .toBe(true);
  await apiStepUp(creator);
  const requested = await creator.call.post("/v1/wallet/payouts", { data: { amountPaise: "50000" }, headers: { "idempotency-key": idempotencyKey() } });
  expect(requested.status(), await requested.text()).toBe(201);
  const payoutId = (await requested.json()).id as string;

  const finance = await staffMember(playwright, "Fin Ance", ["finance_admin"]);
  await openAdmin(page, finance.email, `/admin/refunds?orderId=${refunded.orderId}`, "Refunds");
  await expect(adminNav(page).getByRole("link", { name: "Moderation" })).toHaveCount(0);
  await page.getByRole("button", { name: `Approve refund ${refundId}` }).click();
  const before = await mailCount(finance.email);
  await page.getByRole("dialog", { name: /^Approve refund of/ }).getByRole("button", { name: "Approve refund" }).click();
  // Money moves only after a fresh step-up: the app asks for the emailed code and carries on with the same request.
  const stepUp = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(stepUp).toBeVisible();
  await enterCode(page, await codeAfter(finance.email, before));
  await expect(stepUp).toBeHidden();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect.poll(async () => (await (await refunded.call.get("/v1/orders")).json()).items[0].status, { timeout: 45_000, message: "the order is refunded" }).toBe("REFUNDED");

  await page.goto(`/admin/payouts?status=REQUESTED&ownerId=${creator.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Payouts" })).toBeVisible();
  const approve = page.getByRole("button", { name: `Approve payout ${payoutId}` });
  await approve.click();
  const before2 = await mailCount(finance.email);
  await page.getByRole("dialog", { name: /^Approve payout of/ }).getByRole("button", { name: "Approve payout" }).click();
  // The five minute window from the refund is still open, so this one goes straight through; if it has lapsed the dialog asks again.
  await answerStepUp(page, finance.email, before2);
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect
    .poll(async () => (await (await creator.call.get("/v1/wallet/payouts")).json()).items.find((p: { id: string }) => p.id === payoutId)?.status, { timeout: 45_000 })
    .toBe("APPROVED");
  await page.goto(`/admin/payouts/${payoutId}`);
  await expect(page.getByRole("heading", { level: 1, name: `Payout ${payoutId}` })).toBeVisible();
  await expect(page.getByText("Approved by", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: `Approve payout ${payoutId}` })).toHaveCount(0);
  await expect(page.getByText("Awaiting transfer").first()).toBeVisible();
  const details = page.getByRole("region", { name: "Transfer details" });
  await expect(details.getByText(accountNumber)).toBeVisible();
  await expect(details.getByText("HDFC0001234")).toBeVisible();

  // The approver may not confirm the transfer (maker-checker): a second finance member marks it paid with the bank reference.
  const checker = await staffMember(playwright, "Fin Checker", ["finance_admin"]);
  const device = await newDevice(browser, size);
  const page2 = await device.newPage();
  await openAdmin(page2, checker.email, `/admin/payouts/${payoutId}`, `Payout ${payoutId}`);
  await page2.getByRole("button", { name: `Mark payout ${payoutId} paid` }).click();
  const markPaid = page2.getByRole("dialog", { name: /^Mark payout of .* paid\?$/ });
  await markPaid.getByLabel("Bank / UPI reference (UTR)").fill("  UTRE2E123456  ");
  const before3 = await mailCount(checker.email);
  await markPaid.getByRole("button", { name: "Mark paid" }).click();
  await answerStepUp(page2, checker.email, before3);
  await expect(page2.getByRole("dialog")).toBeHidden();
  await expect
    .poll(async () => (await (await creator.call.get("/v1/wallet/payouts")).json()).items.find((p: { id: string }) => p.id === payoutId), { timeout: 45_000 })
    .toMatchObject({ status: "PAID", utr: "UTRE2E123456" });
  await expect(page2.getByRole("button", { name: `Mark payout ${payoutId} paid` })).toHaveCount(0);
  await device.close();

  for (const c of [creator, refunded, sold]) await c.call.dispose();
});

test("an admin suspends a member, who then cannot sign in", async ({ page, browser, playwright, viewport }) => {
  const target = await apiMember(playwright, "Soon Suspended");
  const admin = await staffMember(playwright, "Sue Spender", ["super_admin"]);
  await openAdmin(page, admin.email, `/admin/users?q=${encodeURIComponent(target.email)}`, "Users");
  await page.getByRole("link", { name: "Soon Suspended" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Soon Suspended" })).toBeVisible();
  await page.getByRole("button", { name: "Suspend", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Suspend this member?" });
  await dialog.getByLabel("Reason").fill("e2e: abuse");
  const before = await mailCount(admin.email);
  await dialog.getByRole("button", { name: "Suspend", exact: true }).click();
  await answerStepUp(page, admin.email, before);
  await expect(page.getByRole("status").filter({ hasText: "Member suspended." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Unsuspend" })).toBeVisible();

  // Their open session ended, and a new sign-in is refused with a reason.
  expect([401, 403]).toContain((await target.call.get("/v1/me")).status());
  const context = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const other = await context.newPage();
  await other.goto("/sign-in");
  await other.getByLabel("Email address").fill(target.email);
  const codes = await mailCount(target.email);
  await other.getByRole("button", { name: "Email me a code" }).click();
  const refused = other.getByRole("alert").filter({ hasText: /suspended/i });
  const asked = other.getByRole("heading", { name: "Check your email" });
  await expect(refused.or(asked)).toBeVisible();
  if (await asked.isVisible()) {
    await enterCode(other, await codeAfter(target.email, codes));
    await expect(refused).toBeVisible();
  }
  await expect(other).not.toHaveURL(/\/(home|onboarding)/);
  await context.close();
  await target.call.dispose();
});

test("editing a role changes the menu of the member who holds it after a reload", async ({ page, browser, playwright, viewport }) => {
  const key = `e2e_role_${hex()}`;
  const name = `E2E role ${key.slice(-8)}`;
  const holder = await apiMember(playwright, "Role Holder");
  await withAdmin(
    async (api) => {
      await ok(await api.post("/v1/admin/roles", { data: { key, name, scope: "PLATFORM", permissionKeys: ["user.view", "moderation.review"] } }), "create role");
      await ok(await api.post(`/v1/admin/users/${holder.id}/roles`, { data: { roleKey: key } }), "grant role");
    },
    { stepUp: true },
  );
  const admin = await staffMember(playwright, "Rita Roles", ["super_admin"]);

  const holderContext = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const holderPage = await holderContext.newPage();
  await openAdmin(holderPage, holder.email, "/admin", "Overview");
  await expect(adminNav(holderPage).getByRole("link", { name: "Moderation" })).toBeVisible();
  await expect(adminNav(holderPage).getByRole("link", { name: "Users" })).toBeVisible();

  await openAdmin(page, admin.email, "/admin/roles", "Roles");
  await page.getByRole("link", { name: `Edit ${name}` }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const permission = page.getByRole("checkbox", { name: /^moderation\.review/ });
  await expect(permission).toBeChecked();
  await permission.uncheck();
  // Editing a role's permissions is confirmed with a step-up.
  const beforeSave = await mailCount(admin.email);
  await page.getByRole("button", { name: "Save changes" }).click();
  await answerStepUp(page, admin.email, beforeSave);
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await holderPage.reload();
  await expect(holderPage.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  await expect(adminNav(holderPage).getByRole("link", { name: "Users" })).toBeVisible();
  await expect(adminNav(holderPage).getByRole("link", { name: "Moderation" })).toHaveCount(0);
  await holderContext.close();
  await holder.call.dispose();
});

test("a campaign written by one admin is approved by another, previews in a sandbox and sends a test mail", async ({ page, browser, playwright, viewport }) => {
  const adminA = await staffMember(playwright, "Anna Author", ["super_admin"]);
  const adminB = await staffMember(playwright, "Bo Approver", ["super_admin"]);
  const subject = `E2E campaign ${hex()}`;
  const word = `marker${hex(3)}`;

  await openAdmin(page, adminA.email, "/admin/campaigns", "Campaigns");
  await page.getByRole("button", { name: "New campaign" }).click();
  const form = page.getByRole("dialog", { name: "New campaign" });
  await form.getByLabel("Name").fill(`E2E ${word}`);
  await form.getByLabel("Subject").fill(subject);
  await form.getByLabel("Message").fill(`Hello from the e2e test, ${word}.`);
  await form.getByLabel("Roles").fill("e2e_nobody_has_this_role");
  {
    const code = await mailCount(adminA.email);
    await form.getByRole("button", { name: "Create draft" }).click();
    await answerStepUp(page, adminA.email, code);
  }
  await expect(page).toHaveURL(/\/admin\/campaigns\/[0-9a-f-]{36}$/);
  const campaignUrl = page.url();
  await expect(page.getByRole("heading", { level: 1, name: `E2E ${word}` })).toBeVisible();

  // The author may not approve their own campaign.
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

  // The preview is the mail as the sender renders it, in an iframe with no permissions at all.
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const frame = page.locator("iframe[title='Email preview']");
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute("sandbox", "");
  await expect(page.frameLocator("iframe[title='Email preview']").getByText(word)).toBeVisible();

  // A test mail reaches the author's own inbox.
  const sent = await mailCount(adminA.email);
  {
    const code = await mailCount(adminA.email);
    await page.getByRole("button", { name: "Send test to me" }).click();
    await answerStepUp(page, adminA.email, code);
  }
  await expect(page.getByRole("status").filter({ hasText: "Test sent to your own address." })).toBeVisible();
  await expect
    .poll(async () => (await mailTo(adminA.email)).slice(sent).some((m) => m.subject === `[Test] ${subject}` && m.text.includes(word)), { timeout: 30_000, message: "the test mail arrived at the fake Resend" })
    .toBe(true);

  // The second admin approves it.
  const context = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const second = await context.newPage();
  await signIn(second, adminB.email, new URL(campaignUrl).pathname);
  await expect(second.getByRole("heading", { level: 1, name: `E2E ${word}` })).toBeVisible();
  await second.getByRole("button", { name: "Approve", exact: true }).click();
  {
    const code = await mailCount(adminB.email);
    await second.getByRole("dialog", { name: "Approve this campaign?" }).getByRole("button", { name: "Approve", exact: true }).click();
    await answerStepUp(second, adminB.email, code);
  }
  await expect(second.getByText(new RegExp(`Approved by ${adminB.id}`))).toBeVisible();
  await context.close();
  await adminA.call.dispose();
  await adminB.call.dispose();
});

test("the analytics CSV downloads under the file name the API gives it", async ({ page, playwright }) => {
  const admin = await staffMember(playwright, "Ana Lytics", ["super_admin"]);
  const token = trackToken(page);
  await openAdmin(page, admin.email, "/admin/analytics", "Analytics");
  await expect(page.getByRole("region", { name: "Daily series" })).toBeVisible();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  const download = await downloading;
  const name = download.suggestedFilename();

  // What the API itself calls the file for the same request.
  const api = await asToken(token());
  const direct = await api.get("/v1/admin/analytics/export", { params: { keys: "signups" } });
  expect(direct.status()).toBe(200);
  const header = direct.headers()["content-disposition"] ?? "";
  expect(header).toContain(`filename="${name}"`);
  expect(name).toMatch(/\.csv$/);
  await expect(page.getByRole("status").filter({ hasText: `Downloaded ${name}.` })).toBeVisible();
  const path = await download.path();
  const { readFileSync } = await import("node:fs");
  expect(readFileSync(path, "utf8").split("\n")[0]).toMatch(/^day,/);
  await api.dispose();
  await admin.call.dispose();
});

test("a setting and a flag change appear in the audit log, found by action", async ({ page, playwright }) => {
  const admin = await staffMember(playwright, "Audi Tor", ["super_admin"]);
  const address = `E2E Street ${hex()}`;
  const flagKey = `e2e_flag_${hex()}`;
  await openAdmin(page, admin.email, "/admin/settings", "Settings");
  await page.getByLabel(/^Platform address/).fill(address);
  await page.getByRole("button", { name: /^Review 1 change/ }).click();
  {
    const code = await mailCount(admin.email);
    await page.getByRole("dialog", { name: "Save these settings?" }).getByRole("button", { name: "Save settings" }).click();
    await answerStepUp(page, admin.email, code);
  }
  await expect(page.getByRole("status").filter({ hasText: "Saved 1 setting." })).toBeVisible();

  await page.goto("/admin/flags");
  await expect(page.getByRole("heading", { level: 1, name: "Feature flags" })).toBeVisible();
  const created = page.getByRole("region", { name: "New flag" });
  await created.getByLabel("Key").fill(flagKey);
  await created.getByRole("checkbox", { name: "Enabled" }).check();
  await created.getByRole("button", { name: "Review new flag" }).click();
  {
    const code = await mailCount(admin.email);
    await page.getByRole("dialog", { name: `Create ${flagKey}?` }).getByRole("button", { name: "Save flag" }).click();
    await answerStepUp(page, admin.email, code);
  }
  await expect(page.getByRole("status").filter({ hasText: `Saved ${flagKey}.` })).toBeVisible();

  const auditFor = async (action: string, targetId: string) => {
    await page.goto("/admin/audit");
    await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
    const filters = page.getByRole("search", { name: "Filter the audit log" });
    await filters.getByLabel("Action").fill(action);
    await filters.getByLabel("Target id").fill(targetId);
    await filters.getByRole("button", { name: "Filter" }).click();
    await expect(page).toHaveURL(new RegExp(`action=${action.replace(".", "\\.")}`));
  };
  await auditFor("setting.update", "platform_address");
  const settingRow = page.getByRole("row").filter({ hasText: "setting.update" }).filter({ hasText: "platform_setting platform_address" });
  await expect(settingRow.first()).toBeVisible();
  const settingEntry = settingRow.filter({ has: page.locator("details") }).first();
  await settingEntry.getByText("Show", { exact: true }).click();
  await expect(page.getByText(address).first()).toBeVisible();
  // Filtering by action leaves out everything else.
  await expect(page.getByText("flag.update")).toHaveCount(0);

  await auditFor("flag.update", flagKey);
  const flagRow = page.getByRole("row").filter({ hasText: "flag.update" }).filter({ hasText: `feature_flag ${flagKey}` });
  await expect(flagRow).toHaveCount(1);
  await flagRow.getByText("Show", { exact: true }).click();
  await expect(flagRow.getByText('"enabled": true')).toBeVisible();
  await admin.call.dispose();
});

test("a member without admin permission gets the same 404 at /admin as for any missing page", async ({ page, playwright }) => {
  const member = await apiMember(playwright, "Plain Person");
  await signIn(page, member.email, "/home");
  await expect(page).toHaveURL(/\/home/);
  for (const path of ["/admin", "/admin/users", "/admin/finance"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "We could not find that page" }), path).toBeVisible();
  }
  // And the API refuses them too.
  expect((await member.call.get("/v1/admin/users")).status()).toBe(403);
  await member.call.dispose();
});

test("a moderator who types a money address gets the no-access page, not the money", async ({ page, playwright }) => {
  const moderator = await staffMember(playwright, "Mo Derator Two", ["moderator"]);
  await openAdmin(page, moderator.email, "/admin/refunds", "Refunds");
  await expect(page.getByRole("heading", { name: "Refunds", level: 1 })).toBeVisible();
  await expect(page.getByText("You don't have access", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "We could not find that page" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Approve refund/ })).toHaveCount(0);
  await expect(page.getByRole("table")).toHaveCount(0);
  await moderator.call.dispose();
});

for (const scheme of ["light", "dark"] as const) {
  test(`admin home, a table page and a form have no serious accessibility issues (${scheme})`, async ({ page, playwright }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const admin = await staffMember(playwright, `Axe Admin ${scheme}`, ["super_admin"]);
    const settled = quietNetwork(page);
    const issues = async () => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
    };
    await openAdmin(page, admin.email, "/admin", "Overview");
    await expect(page.getByRole("region", { name: "Needs action" })).toBeVisible();
    await settled();
    expect(await issues(), "admin home").toEqual([]);

    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { level: 1, name: "Users" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Axe Admin " + scheme })).toBeVisible();
    await settled();
    expect(await issues(), "users table").toEqual([]);

    await page.goto("/admin/roles/new");
    await expect(page.getByRole("heading", { level: 1, name: "New role" })).toBeVisible();
    await expect(page.getByLabel("Key")).toBeVisible();
    await settled();
    expect(await issues(), "new role form").toEqual([]);

    await page.goto("/admin/settings");
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await expect(page.getByLabel(/^Platform address/)).toBeVisible();
    await settled();
    expect(await issues(), "settings form").toEqual([]);
    await admin.call.dispose();
  });
}

