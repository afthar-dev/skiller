import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let session: { status: string; me: { profile: { handle: string } } | null };
vi.mock("@/features/auth", () => ({ useSession: () => session }));
vi.mock("./follow-button", () => ({ FollowButton: ({ handle }: { handle: string }) => <button>Follow {handle}</button> }));

import { ProfileActions } from "./profile-actions";

beforeEach(() => {
  session = { status: "signedIn", me: { profile: { handle: "ada" } } };
});

describe("ProfileActions", () => {
  it("offers Message beside Follow on someone else's profile", () => {
    render(<ProfileActions handle="grace" />);
    expect(screen.getByRole("link", { name: /Message/ })).toHaveAttribute("href", "/messages/new?to=grace");
    expect(screen.getByRole("button", { name: "Follow grace" })).toBeInTheDocument();
  });

  it("offers only Edit profile on your own", () => {
    render(<ProfileActions handle="Ada" />);
    expect(screen.getByRole("link", { name: "Edit profile" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Message/ })).not.toBeInTheDocument();
  });

  it("leaves Message out for a visitor who is not signed in", () => {
    session = { status: "signedOut", me: null };
    render(<ProfileActions handle="grace" />);
    expect(screen.queryByRole("link", { name: /Message/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Follow grace" })).toBeInTheDocument();
  });
});
