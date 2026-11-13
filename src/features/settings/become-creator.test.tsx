import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reload = vi.fn();
let me: { profile: { isCreator: boolean } };
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me, reload }), onSessionEnded: () => () => undefined }));

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...a: unknown[]) => post(...a) } };
});

import { BecomeCreator } from "./become-creator";
import { apiError, renderWithClient } from "./test-utils";

beforeEach(() => {
  reload.mockReset().mockResolvedValue(undefined);
  post.mockReset();
  me = { profile: { isCreator: false } };
});

describe("BecomeCreator", () => {
  it("keeps the button disabled until the terms are ticked", async () => {
    renderWithClient(<BecomeCreator />);
    const button = screen.getByRole("button", { name: /become a creator/i });
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    expect(button).toBeEnabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    expect(button).toBeDisabled();
  });

  it("sends acceptTerms and refreshes me on success", async () => {
    post.mockResolvedValue({ data: { isCreator: true, changed: true }, response: { status: 200 } });
    renderWithClient(<BecomeCreator />);
    await userEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    await userEvent.click(screen.getByRole("button", { name: /become a creator/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/me/become-creator", { body: { acceptTerms: true } }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("status")).toHaveTextContent(/you are now a creator/i);
  });

  it("shows a message and does not refresh when it fails", async () => {
    post.mockResolvedValue(apiError(500));
    renderWithClient(<BecomeCreator />);
    await userEvent.click(screen.getByRole("checkbox", { name: /terms/i }));
    await userEvent.click(screen.getByRole("button", { name: /become a creator/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(reload).not.toHaveBeenCalled();
  });

  it("tells an existing creator and offers Studio instead of the form", () => {
    me = { profile: { isCreator: true } };
    renderWithClient(<BecomeCreator />);
    expect(screen.queryByRole("button", { name: /become a creator/i })).not.toBeInTheDocument();
    expect(screen.getByText(/already a creator/i)).toBeInTheDocument();
  });
});
