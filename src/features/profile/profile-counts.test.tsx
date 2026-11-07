import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProfileCounts } from "./profile-counts";
import { profileKeys } from "./queries";

function renderCounts(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <ProfileCounts handle="Ada" followersCount={3} followingCount={2} />
    </QueryClientProvider>,
  );
}

describe("ProfileCounts", () => {
  it("shows the server-rendered numbers until the profile query has data", () => {
    renderCounts(new QueryClient());
    expect(screen.getByRole("link", { name: "3 followers" })).toHaveAttribute("href", "/u/Ada/followers");
    expect(screen.getByRole("link", { name: "2 following" })).toBeInTheDocument();
  });

  it("follows the cached profile, so a follow shows without a reload", async () => {
    const client = new QueryClient();
    renderCounts(client);
    act(() => client.setQueryData(profileKeys.profile("Ada"), { handle: "Ada", followersCount: 4, followingCount: 2, isFollowing: true }));
    expect(await screen.findByRole("link", { name: "4 followers" })).toBeInTheDocument();
    act(() => client.setQueryData(profileKeys.profile("Ada"), { handle: "Ada", followersCount: 1, followingCount: 2, isFollowing: false }));
    expect(await screen.findByRole("link", { name: "1 follower" })).toBeInTheDocument();
  });
});
