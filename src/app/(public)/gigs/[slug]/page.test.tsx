import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gig, NOTICE, pkg } from "@/test/gig-support";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a), visitorIp: async () => "203.0.113.9" }));
// The page must not read the visitor: any call into the request cookies or headers fails the test.
vi.mock("next/headers", () => ({
  cookies: () => {
    throw new Error("gig pages must not read cookies");
  },
  headers: () => {
    throw new Error("gig pages must not read headers");
  },
}));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
const session = vi.hoisted(() => ({ value: { status: "signedOut", me: null, error: null, retry: () => {} } as Record<string, unknown> }));
vi.mock("@/features/auth", () => ({ useSession: () => session.value }));

import GigPage, { generateMetadata } from "./page";

const props = (slug = "logo-design") => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  publicFetch.mockReset();
  notFound.mockClear();
  session.value = { status: "signedOut", me: null, error: null, retry: () => {} };
});

describe("gig page", () => {
  it("is a real 404 for a gig that is missing, not live, hidden or removed (the API answers 404 for each)", async () => {
    publicFetch.mockResolvedValue(null);
    await expect(GigPage(props("nobody"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    const meta = await generateMetadata(props("nobody"));
    expect(meta.robots).toMatchObject({ index: false });
  });

  it("reads public data only: no visitor address, no cookies, tagged for refresh", async () => {
    publicFetch.mockResolvedValue(gig());
    render(await GigPage(props()));
    expect(publicFetch).toHaveBeenCalledWith("/v1/gigs/logo-design", { tags: ["gig:logo-design"] });
    for (const call of publicFetch.mock.calls) expect(call[1]).not.toHaveProperty("clientIp");
  });

  it("has title, description, canonical and Open Graph metadata with the cover", async () => {
    publicFetch.mockResolvedValue(gig());
    const meta = await generateMetadata(props());
    expect(meta.title).toBe("I will design your logo");
    expect(meta.description).toBe("Line one <b>not bold</b> Line two");
    expect(meta.alternates?.canonical).toBe("/gigs/logo-design");
    expect(meta.openGraph).toMatchObject({ title: "I will design your logo", url: "/gigs/logo-design", images: [{ url: "https://media.test/cover.webp" }] });
  });

  it("writes Service JSON-LD with one Offer per package, in rupees from the paise strings", async () => {
    publicFetch.mockResolvedValue(gig());
    const { container } = render(await GigPage(props()));
    const ld = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(ld["@type"]).toBe("Service");
    expect(ld.url).toBe("http://site.test/gigs/logo-design");
    expect(ld.provider).toMatchObject({ "@type": "Person", name: "Ada Lovelace" });
    expect(ld.offers.map((o: { price: string; priceCurrency: string }) => [o.price, o.priceCurrency])).toEqual([
      ["499.00", "INR"],
      ["999.00", "INR"],
      ["2499.00", "INR"],
    ]);
  });

  it("cannot be broken out of the JSON-LD script by text in the gig", async () => {
    publicFetch.mockResolvedValue(gig({ title: "</script><script>alert(1)</script>" }));
    const { container } = render(await GigPage(props()));
    // The Service and the breadcrumb: both stay whole scripts that parse as JSON.
    const scripts = [...container.querySelectorAll("script")];
    expect(scripts).toHaveLength(2);
    for (const script of scripts) expect(() => JSON.parse(script.textContent!)).not.toThrow();
  });

  it("shows each package with the API price strings, delivery and features, and the payment notice as given", async () => {
    publicFetch.mockResolvedValue(gig({ packages: [pkg("BASIC"), pkg("STANDARD", { pricePaise: "123456789" })] }));
    render(await GigPage(props()));
    const packages = screen.getByRole("heading", { name: "Packages" }).closest("section")!;
    expect(within(packages).getByText("₹499")).toBeInTheDocument();
    expect(within(packages).getByText("₹12,34,567.89")).toBeInTheDocument();
    expect(within(packages).getByText("3 days")).toBeInTheDocument();
    expect(within(packages).getAllByText("Source files")).toHaveLength(2);
    expect(screen.getByRole("note")).toHaveTextContent(NOTICE);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Basic", "Standard"]);
  });

  it("shows the description as plain text with line breaks, never as markup", async () => {
    publicFetch.mockResolvedValue(gig());
    render(await GigPage(props()));
    const about = screen.getByRole("heading", { name: "About this gig" }).closest("section")!;
    expect(about.querySelector("b")).toBeNull();
    const text = within(about).getByText(/Line one <b>not bold<\/b>/);
    expect(text.className).toContain("whitespace-pre-line");
    expect(screen.getByText(/Yes\.\s*Two rounds\./).className).toContain("whitespace-pre-line");
  });

  it("switches package with the tabs on a phone", async () => {
    publicFetch.mockResolvedValue(gig());
    render(await GigPage(props()));
    const standard = screen.getByRole("tab", { name: "Standard" });
    expect(screen.getByRole("tab", { name: "Basic" })).toHaveAttribute("aria-selected", "true");
    await userEvent.click(standard);
    expect(standard).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Basic" })).toHaveAttribute("aria-selected", "false");
  });

  it("asks a signed-out visitor to sign in and brings them back to the gig", async () => {
    publicFetch.mockResolvedValue(gig());
    render(await GigPage(props()));
    const link = screen.getByRole("link", { name: /Sign in to message the seller/ });
    expect(link).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent("/gigs/logo-design")}`);
  });

  it("sends a signed-in member to the compose screen for this gig, and the seller to Studio", async () => {
    publicFetch.mockResolvedValue(gig());
    session.value = { status: "signedIn", me: { profile: { handle: "bob" } }, error: null, retry: () => {} };
    const { unmount } = render(await GigPage(props()));
    expect(screen.getByRole("link", { name: /Message seller/ })).toHaveAttribute("href", "/messages/new?gig=g1&slug=logo-design");
    unmount();
    session.value = { status: "signedIn", me: { profile: { handle: "Ada" } }, error: null, retry: () => {} };
    render(await GigPage(props()));
    expect(screen.queryByRole("link", { name: /Message seller/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit in Studio" })).toHaveAttribute("href", "/studio/gigs/g1");
  });

  it("links the seller to their profile and lists the cover and gallery as pictures", async () => {
    publicFetch.mockResolvedValue(gig());
    render(await GigPage(props()));
    expect(screen.getAllByRole("link", { name: "Ada Lovelace" })[0]).toHaveAttribute("href", "/u/ada");
    expect(screen.getAllByRole("button", { name: /Show picture/ })).toHaveLength(2);
  });
});
