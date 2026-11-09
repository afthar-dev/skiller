import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: vi.fn() } };
});

import { LearningList } from "./learning-list";

const enrolment = (over: Record<string, unknown>) => ({
  id: "e1",
  courseId: "c1",
  courseSlug: "intro",
  courseTitle: "Intro to Design",
  thumbnailAssetId: null,
  thumbnailUrl: null,
  courseStatus: "PUBLISHED",
  progressPct: 20,
  completedAt: null,
  ...over,
});

function renderList(items: unknown[]) {
  get.mockResolvedValue({ data: { items, nextCursor: null }, response: { status: 200 } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LearningList />
    </QueryClientProvider>,
  );
}

describe("LearningList thumbnails", () => {
  it("shows a lazy thumbnail when the API gives a URL and the placeholder when it does not", async () => {
    renderList([
      enrolment({ thumbnailUrl: "https://media.example/t/c1-1024.webp" }),
      enrolment({ id: "e2", courseSlug: "other", courseTitle: "Other course" }),
    ]);
    const img = await screen.findByRole("img", { name: /Intro to Design/ });
    expect(img).toHaveAttribute("src", "https://media.example/t/c1-1024.webp");
    expect(img).toHaveAttribute("loading", "lazy");
    expect(screen.queryByRole("img", { name: /Other course/ })).not.toBeInTheDocument();
  });
});
