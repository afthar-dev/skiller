import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reload = vi.fn(async () => {});
let me: { profile: Record<string, unknown> };
vi.mock("@/features/auth", () => ({ useSession: () => ({ me, status: "signedIn", reload }) }));
vi.mock("./refresh-profile", () => ({ refreshPublicProfile: vi.fn(async () => {}) }));

// The real field is tested with the upload engine; here a button stands for "the API finished the picture".
vi.mock("@/components/upload-field", () => ({
  UploadField: ({ purpose, label, onReady }: { purpose: string; label?: string; onReady(id: string, urls: null): void }) => (
    <button type="button" onClick={() => onReady(`new-${purpose}`, null)}>
      {label}
    </button>
  ),
}));

const get = vi.fn();
const patch = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), PATCH: (...a: unknown[]) => patch(...a) } };
});

import { ProfileImagesForm } from "./profile-images-form";

const profile = (over: Record<string, unknown> = {}) => ({ userId: "u1", handle: "ada", displayName: "Ada Lovelace", avatarAssetId: null, bannerAssetId: null, ...over });
const asset = (id: string) => ({ data: { id, status: "READY", urls: { "256": `https://media.test/${id}/256.webp`, "1024": `https://media.test/${id}/1024.webp` } }, response: { status: 200 } });

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ProfileImagesForm />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  get.mockReset();
  patch.mockReset();
  reload.mockClear();
  me = { profile: profile() };
});

describe("ProfileImagesForm", () => {
  it("falls back to initials and offers upload when there are no pictures", () => {
    renderForm();
    expect(screen.getByTestId("avatar-initials")).toHaveTextContent("AL");
    expect(document.querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: "Upload avatar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove avatar" })).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it("points the profile at a finished upload", async () => {
    patch.mockResolvedValue({ data: { handle: "ada" }, response: { status: 200 } });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Upload avatar" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/v1/me/profile", { body: { avatarAssetId: "new-avatar" } }));
    await userEvent.click(screen.getByRole("button", { name: "Upload banner" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/v1/me/profile", { body: { bannerAssetId: "new-banner" } }));
    expect(reload).toHaveBeenCalled();
  });

  it("shows the current picture, and replacing it sends the new asset id", async () => {
    me = { profile: profile({ avatarAssetId: "old" }) };
    get.mockImplementation(async (_path: string, opts: { params: { path: { id: string } } }) => asset(opts.params.path.id));
    patch.mockResolvedValue({ data: { handle: "ada" }, response: { status: 200 } });
    renderForm();
    await waitFor(() => expect(document.querySelector("img")).toHaveAttribute("src", "https://media.test/old/256.webp"));
    expect(screen.queryByTestId("avatar-initials")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Replace avatar" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/v1/me/profile", { body: { avatarAssetId: "new-avatar" } }));
  });

  it("removes a picture by clearing the asset id", async () => {
    me = { profile: profile({ bannerAssetId: "b1" }) };
    get.mockImplementation(async (_p: string, o: { params: { path: { id: string } } }) => asset(o.params.path.id));
    patch.mockResolvedValue({ data: { handle: "ada" }, response: { status: 200 } });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Remove banner" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/v1/me/profile", { body: { bannerAssetId: null } }));
  });

  it("shows an error when the profile could not be updated", async () => {
    patch.mockResolvedValue({ error: { error: { code: "INTERNAL", message: "x" } }, response: { status: 500 } });
    renderForm();
    await userEvent.click(screen.getByRole("button", { name: "Upload avatar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
  });

  it("keeps initials when the asset cannot be read", async () => {
    me = { profile: profile({ avatarAssetId: "gone" }) };
    get.mockResolvedValue({ error: { error: { code: "MEDIA_NOT_FOUND", message: "x" } }, response: { status: 404 } });
    renderForm();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(screen.getByTestId("avatar-initials")).toBeInTheDocument();
  });
});
