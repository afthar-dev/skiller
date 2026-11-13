import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

import { FaqsTab } from "./faqs-tab";
import { studioGig } from "@/test/gig-support";
import { fail, ok, renderWithClient, wire } from "@/test/studio-support";

let data = studioGig();
const sent = () => (api.PATCH.mock.calls.at(-1)![1] as { body: { faqs: Array<{ question: string; answer: string }> } }).body.faqs;

beforeEach(() => {
  data = studioGig({ faqs: [{ question: "Q one", answer: "A one" }, { question: "Q two", answer: "A two" }] });
  wire(api, { "PATCH /v1/studio/gigs/{id}": (o) => ok({ ...data, ...(o.body as object) }) });
});

describe("gig FAQs", () => {
  it("adds a question and saves the list", async () => {
    renderWithClient(<FaqsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a question" }));
    await userEvent.type(screen.getByLabelText("Question 3"), "  Do you ship fast?  ");
    await userEvent.type(screen.getByLabelText("Answer 3"), "Yes.");
    await userEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalled());
    expect(sent()).toEqual([
      { question: "Q one", answer: "A one" },
      { question: "Q two", answer: "A two" },
      { question: "Do you ship fast?", answer: "Yes." },
    ]);
    expect(await screen.findByText("Questions saved")).toBeInTheDocument();
  });

  it("reorders with the move buttons", async () => {
    renderWithClient(<FaqsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Move question 2 earlier" }));
    expect(screen.getByLabelText("Question 1")).toHaveValue("Q two");
    expect(screen.getByRole("button", { name: "Move question 1 earlier" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalled());
    expect(sent().map((f) => f.question)).toEqual(["Q two", "Q one"]);
  });

  it("deletes a question and can end with an empty list", async () => {
    renderWithClient(<FaqsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete question 1" }));
    expect(screen.queryByDisplayValue("Q one")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete question 1" }));
    expect(screen.getByText("No questions yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save questions" }));
    await waitFor(() => expect(sent()).toEqual([]));
  });

  it("does not send a question without an answer", async () => {
    renderWithClient(<FaqsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a question" }));
    await userEvent.type(screen.getByLabelText("Question 3"), "Half a question");
    await userEvent.click(screen.getByRole("button", { name: "Save questions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Question 3 needs both/);
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("shows why a save failed", async () => {
    wire(api, { "PATCH /v1/studio/gigs/{id}": () => fail(422, "VALIDATION_FAILED", { fields: { "faqs.0.answer": ["answer is too long"] } }) });
    renderWithClient(<FaqsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Save questions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Not saved. answer is too long");
  });

  it("is read-only when the gig is locked", () => {
    renderWithClient(<FaqsTab gig={data} locked />);
    expect(screen.getByLabelText("Question 1")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save questions" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a question" })).not.toBeInTheDocument();
  });
});
