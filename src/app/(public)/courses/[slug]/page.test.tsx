import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a), visitorIp: async () => "203.0.113.9" }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("@/features/checkout", () => ({ CourseCta: ({ course }: { course: { slug: string } }) => <button>cta for {course.slug}</button> }));
vi.mock("@/features/reviews", () => ({ ReviewForm: () => null }));
vi.mock("@/features/catalog/reviews-list", () => ({ ReviewsList: () => <div>reviews</div> }));

import CoursePage, { generateMetadata } from "./page";

const course = {
  id: "c1",
  ownerType: "USER",
  ownerId: "u1",
  ownerName: "Ada Lovelace",
  slug: "intro",
  title: "Intro to Design",
  subtitle: "Learn the basics",
  categoryId: "cat1",
  level: "BEGINNER",
  language: "en",
  tags: [],
  pricePaise: "49950",
  thumbnailAssetId: null,
  thumbnailUrl: null,
  promoVideoAssetId: null,
  publishedAt: "2026-01-01T00:00:00.000Z",
  ratingAvg: null,
  ratingCount: 1,
  enrolmentCount: 5,
  description: "## About\n\nHello [x](javascript:alert(1)) world",
};
const curriculum = {
  course: { id: "c1", slug: "intro", title: "Intro to Design" },
  sections: [
    {
      id: "s1",
      title: "Start",
      position: 1,
      durationSec: 600,
      lessons: [
        { id: "l1", title: "Welcome", type: "ARTICLE", position: 1, durationSec: null, isFreePreview: true },
        { id: "l2", title: "Deep dive", type: "VIDEO", position: 2, durationSec: 600, isFreePreview: false },
      ],
    },
  ],
  totals: { sections: 1, lessons: 2, durationSec: 600 },
};
const reviews = { items: [], nextCursor: null, summary: { ratingAvg: null, ratingCount: 1 } };

function serve(courseBody: unknown = course) {
  publicFetch.mockImplementation(async (path: string) => {
    if (path === "/v1/courses/intro") return courseBody;
    if (path === "/v1/courses/intro/curriculum") return curriculum;
    if (path.startsWith("/v1/courses/intro/reviews")) return reviews;
    return null;
  });
}
const props = (slug = "intro") => ({ params: Promise.resolve({ slug }) });

beforeEach(() => {
  publicFetch.mockReset();
  notFound.mockClear();
});

describe("course page", () => {
  it("calls notFound when the course is hidden, flagged or unknown", async () => {
    publicFetch.mockResolvedValue(null);
    await expect(CoursePage(props("nobody"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(publicFetch).toHaveBeenCalledWith("/v1/courses/nobody", { tags: ["course:nobody"] });
  });

  it("has title, description and canonical metadata", async () => {
    serve();
    const meta = await generateMetadata(props());
    expect(meta.title).toBe("Intro to Design");
    expect(meta.description).toBe("Learn the basics");
    expect(meta.alternates?.canonical).toBe("/courses/intro");
  });

  it("is not indexed when the course does not exist", async () => {
    publicFetch.mockResolvedValue(null);
    const meta = await generateMetadata(props("nobody"));
    expect(meta.robots).toMatchObject({ index: false });
  });

  it("writes Course JSON-LD with the price the API gave, in rupees", async () => {
    serve();
    const { container } = render(await CoursePage(props()));
    const ld = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(ld["@type"]).toBe("Course");
    expect(ld.name).toBe("Intro to Design");
    expect(ld.offers).toMatchObject({ "@type": "Offer", price: "499.50", priceCurrency: "INR" });
    expect(ld.provider.name).toBe("Ada Lovelace");
  });

  it("links free-preview lessons to the preview player and locks the rest", async () => {
    serve();
    render(await CoursePage(props()));
    expect(screen.getByRole("link", { name: /Welcome/ })).toHaveAttribute("href", "/courses/intro/preview/l1");
    expect(screen.queryByRole("link", { name: /Deep dive/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Deep dive/).closest("li")).toHaveTextContent(/locked/i);
  });

  it("renders the description as safe markdown and puts the buy control in the slot", async () => {
    serve();
    const { container } = render(await CoursePage(props()));
    expect(screen.getByRole("heading", { name: "About" })).toBeInTheDocument();
    expect(container.innerHTML).not.toContain("javascript:");
    expect(screen.getAllByTestId("course-cta-slot").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "cta for intro" })).toBeInTheDocument();
  });
});
