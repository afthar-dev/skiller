import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});

import { SuccessView } from "./success-view";

const course = {
  data: {
    course: { slug: "intro", title: "Intro to Design" },
    access: "ENROLLED",
    sections: [
      { id: "s1", lessons: [{ id: "l1", title: "Welcome" }, { id: "l2", title: "Next" }] },
      { id: "s2", lessons: [{ id: "l3", title: "Later" }] },
    ],
  },
  response: { status: 200 },
};

function renderView(props: { courseSlug: string | null; orderId?: string | null }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <SuccessView {...props} />
    </QueryClientProvider>,
  );
  return invalidate;
}

beforeEach(() => get.mockReset());

describe("SuccessView", () => {
  it("refreshes My learning and links to the first lesson", async () => {
    get.mockResolvedValue(course);
    const invalidate = renderView({ courseSlug: "intro", orderId: "o1" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["me", "learning"] });
    const link = await screen.findByRole("link", { name: /start the first lesson/i });
    expect(link).toHaveAttribute("href", "/learn/intro/lessons/l1");
    expect(screen.getByRole("link", { name: /your orders/i })).toHaveAttribute("href", "/settings/orders");
  });

  it("falls back to the course when its lessons cannot be read yet", async () => {
    get.mockResolvedValue({ error: { error: { code: "COURSE_NOT_ENROLLED", message: "m", details: null } }, response: { status: 403 } });
    renderView({ courseSlug: "intro" });
    expect(await screen.findByRole("link", { name: /go to the course/i })).toHaveAttribute("href", "/learn/intro");
  });

  it("links to My learning when no course is named", async () => {
    renderView({ courseSlug: null });
    expect(screen.getByRole("link", { name: /my learning/i })).toHaveAttribute("href", "/learning");
    expect(get).not.toHaveBeenCalled();
  });
});
