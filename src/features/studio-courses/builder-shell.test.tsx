import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("next/navigation", () => ({ usePathname: () => "/studio/courses/c1/curriculum" }));

import { BuilderShell } from "./builder-shell";
import { course, ok, renderWithClient, wire } from "@/test/studio-support";

let data = course();

beforeEach(() => {
  data = course();
  wire(api, { "GET /v1/studio/courses/{id}": () => ok(data) });
});

describe("builder shell", () => {
  it("shows the title, the status and the five tabs with the current one marked", async () => {
    renderWithClient(
      <BuilderShell courseId="c1">
        <p>tab body</p>
      </BuilderShell>,
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Intro to Motion" })).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Course sections" });
    expect(tabs.querySelectorAll("a")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Curriculum" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/studio/courses/c1/details");
    expect(screen.getByText("tab body")).toBeInTheDocument();
  });

  it("tells the author a course in review is read-only and offers to withdraw it", async () => {
    data = course({ status: "IN_REVIEW" });
    wire(api, {
      "GET /v1/studio/courses/{id}": () => ok(data),
      "POST /v1/studio/courses/{id}/withdraw": () => ok({ ...data, status: "DRAFT" }),
    });
    renderWithClient(<BuilderShell courseId="c1">x</BuilderShell>);
    expect(await screen.findByText(/in review, so it is read-only/i)).toBeInTheDocument();
    expect(screen.getByText("In review")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Withdraw to draft" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/withdraw", { params: { path: { id: "c1" } } }));
    await waitFor(() => expect(screen.queryByText(/read-only/i)).not.toBeInTheDocument());
  });

  it("shows the rejection reason", async () => {
    data = course({ rejectionReason: "Lesson 3 repeats lesson 2." });
    renderWithClient(<BuilderShell courseId="c1">x</BuilderShell>);
    expect(await screen.findByText("Lesson 3 repeats lesson 2.")).toBeInTheDocument();
    expect(screen.getByText("Rejected")).toBeInTheDocument();
  });

  it("shows an error with a retry when the course cannot be read", async () => {
    wire(api, { "GET /v1/studio/courses/{id}": () => ({ error: { error: { code: "INTERNAL", message: "x" } }, response: { status: 500 } }) });
    renderWithClient(<BuilderShell courseId="c1">x</BuilderShell>);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
