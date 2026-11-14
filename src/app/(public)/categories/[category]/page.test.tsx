import { beforeEach, describe, expect, it, vi } from "vitest";

const getCategories = vi.fn();
vi.mock("@/features/catalog/server", () => ({ getCategories: () => getCategories(), CatalogView: () => null }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import CategoryPage, { generateMetadata } from "./page";

const props = (category: string, search: Record<string, string> = {}) => ({ params: Promise.resolve({ category }), searchParams: Promise.resolve(search) });

beforeEach(() => {
  getCategories.mockReset();
  getCategories.mockResolvedValue([{ id: "c1", slug: "design", name: "Design" }]);
});

describe("category page at /categories/[category]", () => {
  it("has its canonical address under /categories", async () => {
    const meta = await generateMetadata(props("design"));
    expect(meta.alternates?.canonical).toBe("/categories/design");
  });

  it("passes /categories/<slug> as the base for filters and paging", async () => {
    const element = (await CategoryPage(props("design"))) as { props: { children: { props: { basePath: string } }[] } };
    expect(element.props.children[1].props.basePath).toBe("/categories/design");
  });

  it("is a real 404 for an unknown category", async () => {
    await expect(CategoryPage(props("nope"))).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
