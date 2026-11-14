import { describe, expect, it } from "vitest";
import { breadcrumbLd, jsonLdString } from "./json-ld";
import { indexableRequest, isIndexableHost } from "./is-indexable-host";
import { missingMetadata, pageMetadata } from "./site";

describe("isIndexableHost", () => {
  const prod = { siteUrl: "https://skiller.example", production: true };
  it("is true only for the production site's own host in a production deployment", () => {
    expect(isIndexableHost("skiller.example", prod)).toBe(true);
    expect(isIndexableHost("Skiller.Example", prod)).toBe(true);
  });
  it("is false for a preview, staging, localhost or any other address", () => {
    for (const host of ["skiller-git-x.vercel.app", "staging.skiller.example", "localhost:3000", "203.0.113.4", "", null, undefined]) {
      expect(isIndexableHost(host, prod)).toBe(false);
    }
  });
  it("is false everywhere outside a production deployment, even on the site's own host", () => {
    expect(isIndexableHost("skiller.example", { ...prod, production: false })).toBe(false);
  });
  it("is false when the site address is not a valid address", () => {
    expect(isIndexableHost("skiller.example", { siteUrl: "nope", production: true })).toBe(false);
  });
  it("reads VERCEL_ENV and NEXT_PUBLIC_SITE_URL for the request", () => {
    expect(indexableRequest("site.test")).toBe(false);
    process.env.VERCEL_ENV = "production";
    try {
      expect(indexableRequest("site.test")).toBe(true);
      expect(indexableRequest("evil.test")).toBe(false);
    } finally {
      delete process.env.VERCEL_ENV;
    }
  });
});

describe("pageMetadata", () => {
  it("fills title, description, canonical, Open Graph and Twitter from one input", () => {
    const m = pageMetadata({ title: "T", description: "D", path: "/x", images: ["https://i.test/a.png"] });
    expect(m).toMatchObject({
      title: "T",
      description: "D",
      alternates: { canonical: "/x" },
      openGraph: { title: "T", description: "D", url: "/x", type: "website", images: [{ url: "https://i.test/a.png" }] },
      twitter: { card: "summary_large_image", images: ["https://i.test/a.png"] },
    });
    expect(m.robots).toBeUndefined();
  });
  it("can be noindex with follow, and can skip the title suffix", () => {
    const m = pageMetadata({ title: "T", description: "D", path: "/x", noindex: true, absoluteTitle: true });
    expect(m.robots).toEqual({ index: false, follow: true });
    expect(m.title).toEqual({ absolute: "T" });
  });
  it("a missing item is noindex, nofollow", () => {
    expect(missingMetadata("Gone").robots).toEqual({ index: false, follow: false });
  });
});

describe("JSON-LD", () => {
  it("escapes < so nothing can close the script tag, and still parses as JSON", () => {
    const text = jsonLdString({ name: "</script><script>alert(1)</script>" });
    expect(text).not.toContain("<");
    expect(JSON.parse(text).name).toBe("</script><script>alert(1)</script>");
  });
  it("a breadcrumb list has positions, names and absolute addresses", () => {
    const ld = breadcrumbLd([{ name: "Home", path: "/" }, { name: "Courses", path: "/courses" }]);
    expect(ld["@type"]).toBe("BreadcrumbList");
    expect(ld.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "http://site.test/" },
      { "@type": "ListItem", position: 2, name: "Courses", item: "http://site.test/courses" },
    ]);
  });
});
