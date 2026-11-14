import { expect, newMember, test } from "./support/test";

// The policy and headers on a public page, an admin page and a 404 that no API call is behind.
const pages = [
  { name: "a public page", path: "/" },
  { name: "an admin page", path: "/admin" },
  { name: "a page that does not exist", path: "/no-such-page-here" },
];

for (const { name, path } of pages) {
  test(`${name} carries the security headers and a nonce-based policy`, async ({ request }) => {
    const res = await request.get(path, { maxRedirects: 0 });
    const h = res.headers();
    const policy = h["content-security-policy"];
    expect(policy, "enforcing policy").toBeTruthy();
    expect(policy).toMatch(/script-src [^;]*'nonce-[^']+'[^;]*'strict-dynamic'/);
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
    expect(h["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
  });
}

test("the 404 is a real 404 and every script on a page carries that request's nonce", async ({ request }) => {
  const res = await request.get("/no-such-page-here");
  expect(res.status()).toBe(404);
  const html = await res.text();
  const nonce = /'nonce-([^']+)'/.exec(res.headers()["content-security-policy"])![1];
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]).filter((tag) => !/type="application\/ld\+json"/.test(tag));
  expect(scripts.length).toBeGreaterThan(0);
  for (const tag of scripts) expect(tag).toContain(`nonce="${nonce}"`);
});

test("each request gets its own nonce", async ({ request }) => {
  const nonceOf = async () => /'nonce-([^']+)'/.exec((await request.get("/")).headers()["content-security-policy"])![1];
  expect(await nonceOf()).not.toBe(await nonceOf());
});

test("a member page carries the same headers and the policy's nonce reaches its scripts", async ({ page }) => {
  await newMember(page, "Headers Person");
  const res = await page.goto("/home");
  expect(res?.status()).toBe(200);
  const h = res!.headers();
  const policy = h["content-security-policy"];
  expect(policy).toMatch(/script-src [^;]*'nonce-[^']+'[^;]*'strict-dynamic'/);
  expect(policy).not.toContain("unsafe-eval");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
});
