import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import LegalPage, { generateMetadata, generateStaticParams } from "./page";

const props = (doc: string) => ({ params: Promise.resolve({ doc }) });
const docs = ["terms", "privacy", "refunds", "grievance"];

describe("legal pages", () => {
  it("has static params for exactly the four documents", () => {
    expect(generateStaticParams().map((p) => p.doc)).toEqual(docs);
  });

  it.each(docs)("%s renders its title, the updated date and the draft banner", async (doc) => {
    render(await LegalPage(props(doc)));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBeTruthy();
    expect(screen.getByText(/Last updated/)).toHaveTextContent("14 November 2026");
    expect(screen.getByRole("note")).toHaveTextContent("Draft, not yet reviewed");
  });

  it.each(docs)("%s is noindex while it is a draft, and canonical to itself", async (doc) => {
    const meta = await generateMetadata(props(doc));
    expect(meta.robots).toMatchObject({ index: false });
    expect(meta.alternates?.canonical).toBe(`/legal/${doc}`);
  });

  it("an unknown document is a 404 with no index", async () => {
    await expect(LegalPage(props("cookies"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect((await generateMetadata(props("cookies"))).robots).toMatchObject({ index: false });
  });

  it("states the refund rules the API enforces", async () => {
    render(await LegalPage(props("refunds")));
    expect(screen.getByText(/within 7 days of the payment/)).toBeInTheDocument();
    expect(screen.getByText(/less than 30%/)).toBeInTheDocument();
  });

  it("names the grievance officer from env", async () => {
    vi.stubEnv("GRIEVANCE_OFFICER_NAME", "Asha Rao");
    vi.stubEnv("GRIEVANCE_OFFICER_EMAIL", "grievance@skiller.test");
    render(await LegalPage(props("grievance")));
    expect(screen.getByText(/Asha Rao/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "grievance@skiller.test" })).toHaveAttribute("href", "mailto:grievance@skiller.test");
    vi.unstubAllEnvs();
  });
});
