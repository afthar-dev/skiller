import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "./site-footer";

describe("SiteFooter", () => {
  it("links the four legal pages and carries the copyright line", () => {
    render(<SiteFooter />);
    const nav = screen.getByRole("navigation", { name: "Legal" });
    const hrefs = within(nav).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    expect(hrefs).toEqual([
      ["Terms", "/legal/terms"],
      ["Privacy", "/legal/privacy"],
      ["Refunds", "/legal/refunds"],
      ["Grievance officer", "/legal/grievance"],
    ]);
    expect(screen.getByText(new RegExp(`${new Date().getFullYear()} Skiller`))).toBeInTheDocument();
  });
});
