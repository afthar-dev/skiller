import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});
let status: "signedIn" | "signedOut" | "loading" = "signedOut";
vi.mock("@/features/auth", () => ({ useSession: () => ({ status }) }));

import { resetAvailability } from "./availability";
import { HashtagReelGrid } from "./grid";

const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HashtagReelGrid tag="react" sort="top" initial={{ items: [reel("public-a"), reel("blocked-b")], nextCursor: null }} />
    </QueryClientProvider>,
  );
const hrefs = () => screen.getAllByRole("link", { name: /Watch reel/ }).map((l) => l.getAttribute("href"));

beforeEach(() => {
  get.mockReset();
  resetAvailability();
});

describe("a hashtag's reels", () => {
  it("shows the server-rendered page to a visitor without asking again", async () => {
    status = "signedOut";
    wrap();
    expect(hrefs()).toEqual(["/reels/public-a", "/reels/blocked-b"]);
    expect(get).not.toHaveBeenCalled();
  });

  it("asks for a signed-in member's own list: the public page still holds creators they blocked", async () => {
    status = "signedIn";
    get.mockResolvedValue({ data: { items: [reel("public-a")], nextCursor: null }, response: { status: 200 } });
    wrap();
    await screen.findAllByRole("link", { name: /Watch reel/ });
    expect(hrefs()).toEqual(["/reels/public-a"]);
    expect(get).toHaveBeenCalledWith("/v1/hashtags/{tag}/reels", expect.anything());
  });
});
