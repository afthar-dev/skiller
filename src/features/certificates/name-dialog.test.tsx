import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...a: unknown[]) => post(...a) } };
});

import { NameDialog } from "./name-dialog";

const cert = { id: "cert-1", courseTitle: "Intro to Design" };
const done = { id: "cert-1", code: "ABCD1234", courseId: "c1", courseSlug: "intro", courseTitle: "Intro to Design", learnerName: "Ada Lovelace", issuer: "Ada", issuedAt: "2026-11-01T00:00:00.000Z", status: "VALID" };

function renderDialog(onNamed = vi.fn(), onOpenChange = vi.fn()) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <NameDialog certificate={cert} open onOpenChange={onOpenChange} onNamed={onNamed} />
    </QueryClientProvider>,
  );
  return { onNamed, onOpenChange };
}

beforeEach(() => post.mockReset());

describe("NameDialog", () => {
  it("asks for the name, then confirms it is final before anything is sent", async () => {
    renderDialog();
    await userEvent.type(screen.getByLabelText("Your full name"), "  Ada Lovelace ");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText(/cannot be changed/i)).toBeInTheDocument();
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
  });

  it("sends the name once it is confirmed, then reports the certificate", async () => {
    post.mockResolvedValue({ data: done, response: { status: 200 } });
    const { onNamed } = renderDialog();
    await userEvent.type(screen.getByLabelText("Your full name"), "Ada Lovelace");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, use this name" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/me/certificates/{id}/name", { params: { path: { id: "cert-1" } }, body: { name: "Ada Lovelace" } }));
    await waitFor(() => expect(onNamed).toHaveBeenCalledWith(done));
  });

  it("lets the learner go back and change the name", async () => {
    renderDialog();
    await userEvent.type(screen.getByLabelText("Your full name"), "Ada");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Change the name" }));
    expect(screen.getByLabelText("Your full name")).toHaveValue("Ada");
    expect(post).not.toHaveBeenCalled();
  });

  it("does not continue with an empty name or one over 200 characters", async () => {
    renderDialog();
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await userEvent.click(screen.getByLabelText("Your full name"));
    await userEvent.paste("x".repeat(201));
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });

  it("shows the API's refusal and lets the learner correct the name", async () => {
    post.mockResolvedValue({ error: { error: { code: "CERTIFICATE_NAME_INVALID", message: "m", details: null } }, response: { status: 422 } });
    renderDialog();
    await userEvent.type(screen.getByLabelText("Your full name"), "Ada");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, use this name" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/visible characters/i);
    expect(screen.getByRole("button", { name: "Change the name" })).toBeInTheDocument();
  });
});
