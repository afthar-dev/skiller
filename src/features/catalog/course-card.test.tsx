import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CourseCard } from "./course-card";
import type { CourseSummary } from "./types";

const course: CourseSummary = {
  id: "c1",
  ownerType: "USER",
  ownerId: "u1",
  ownerName: "Ada Lovelace",
  slug: "intro-design",
  title: "Intro to Design",
  subtitle: "Learn the basics",
  categoryId: "cat1",
  level: "BEGINNER",
  language: "en",
  tags: [],
  pricePaise: "49900",
  thumbnailAssetId: null,
  thumbnailUrl: null,
  promoVideoAssetId: null,
  publishedAt: "2026-01-01T00:00:00.000Z",
  ratingAvg: 4.6,
  ratingCount: 12,
  enrolmentCount: 340,
};

describe("CourseCard", () => {
  it("links to the course and shows the creator and the price from the API through formatPaise", () => {
    render(<CourseCard course={course} />);
    expect(screen.getByRole("link", { name: /Intro to Design/ })).toHaveAttribute("href", "/courses/intro-design");
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("₹499")).toBeInTheDocument();
  });
  it("shows Free for a free course", () => {
    render(<CourseCard course={{ ...course, pricePaise: "0" }} />);
    expect(screen.getByText("Free")).toBeInTheDocument();
  });
  it("shows the rating only when the API gives one", () => {
    const { rerender } = render(<CourseCard course={course} />);
    expect(screen.getByRole("img", { name: /Rated 4.6 out of 5/ })).toBeInTheDocument();
    rerender(<CourseCard course={{ ...course, ratingAvg: null, ratingCount: 2 }} />);
    expect(screen.queryByRole("img", { name: /Rated/ })).not.toBeInTheDocument();
  });
  it("shows the 1024 px thumbnail lazily, with its size and a description, when the API gives a URL", () => {
    render(<CourseCard course={{ ...course, thumbnailUrl: "https://media.example/t/c1-1024.webp" }} />);
    const img = screen.getByRole("img", { name: /Intro to Design/ });
    expect(img).toHaveAttribute("src", "https://media.example/t/c1-1024.webp");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(img).toHaveAttribute("width", "1024");
    expect(img).toHaveAttribute("height", "576");
  });
  it("keeps the tinted placeholder, with no picture, when there is no thumbnail", () => {
    const { container } = render(<CourseCard course={course} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("[aria-hidden]")).not.toBeNull();
  });
});
