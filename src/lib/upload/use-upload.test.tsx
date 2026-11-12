import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});

import { UploadField } from "@/components/upload-field";
import { UploadEngine } from "./engine";
import { UploadProvider } from "./provider";
import { useUpload } from "./use-upload";

class FakeXHR {
  static all: FakeXHR[] = [];
  upload: { onprogress: ((e: { loaded: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  status = 0;
  open() {}
  setRequestHeader() {}
  send() {
    FakeXHR.all.push(this);
  }
  abort() {
    this.onabort?.();
  }
  getResponseHeader() {
    return '"etag"';
  }
  respond(status: number) {
    this.status = status;
    this.onload?.();
  }
}

const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const png = () => new File([new Uint8Array(8)], "a.png", { type: "image/png", lastModified: 5 });

beforeEach(() => {
  FakeXHR.all = [];
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
  post.mockImplementation(async (path: string) =>
    path === "/v1/media/uploads"
      ? ok({ assetId: "asset-1", partSize: 10, partUrls: ["https://r2.test/obj"], putHeaders: { "Content-Type": "image/png" } }, 201)
      : ok({ id: "asset-1", status: "PROCESSING" }),
  );
});

const engine = () => new UploadEngine({ backoffMs: () => 0, pollMs: 20 });

describe("UploadField", () => {
  it("shows progress and Cancel while sending, then calls onReady with the asset id once the API says READY", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "READY", urls: { "256": "https://cdn.test/a.webp" } }));
    const onReady = vi.fn();
    render(
      <UploadProvider engine={engine()}>
        <UploadField purpose="thumbnail" accept="image/*" onReady={onReady} label="Thumbnail" />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Thumbnail"), png());
    const bar = await screen.findByRole("progressbar", { name: "Upload progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    act(() => FakeXHR.all[0].respond(200));
    await waitFor(() => expect(onReady).toHaveBeenCalledWith("asset-1", { "256": "https://cdn.test/a.webp" }));
    expect(onReady).toHaveBeenCalledTimes(1);
    // attached: the field is empty again instead of claiming a file that may be removed later
    expect(await screen.findByLabelText("Thumbnail")).toBeInTheDocument();
  });

  it("does not attach a finished upload again when the field is shown again (Remove sticks after a remount)", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "READY", urls: null }));
    const onReady = vi.fn();
    function Page() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button onClick={() => setShown((s) => !s)}>toggle</button>
          {shown && <UploadField purpose="avatar" slot="profile-avatar" accept="image/*" onReady={onReady} label="Avatar" />}
        </>
      );
    }
    render(
      <UploadProvider engine={engine()}>
        <Page />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Avatar"), png());
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    act(() => FakeXHR.all[0].respond(200));
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    // the member removes the picture elsewhere, leaves this page and comes back
    await userEvent.click(screen.getByText("toggle"));
    await userEvent.click(screen.getByText("toggle"));
    expect(await screen.findByLabelText("Avatar")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 60));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("attaches the finished upload even though the field was closed when processing ended", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "READY", urls: null }));
    const onReady = vi.fn();
    function Page() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button onClick={() => setShown((s) => !s)}>toggle</button>
          {shown && <UploadField purpose="thumbnail" slot="lesson-video" accept="image/*" onReady={onReady} label="Video" />}
        </>
      );
    }
    render(
      <UploadProvider engine={engine()}>
        <Page />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Video"), png());
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    await userEvent.click(screen.getByText("toggle")); // the editor is collapsed
    act(() => FakeXHR.all[0].respond(200));
    await waitFor(() => expect(onReady).toHaveBeenCalledWith("asset-1", null));
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("tells the member the file is processing between the upload and READY", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "PROCESSING" }));
    render(
      <UploadProvider engine={engine()}>
        <UploadField purpose="thumbnail" accept="image/*" onReady={vi.fn()} label="Thumbnail" />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Thumbnail"), png());
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    act(() => FakeXHR.all[0].respond(200));
    expect(await screen.findByText(/processing your file/i)).toBeInTheDocument();
  });

  it("cancel puts the field back to choosing a file", async () => {
    render(
      <UploadProvider engine={engine()}>
        <UploadField purpose="thumbnail" accept="image/*" onReady={vi.fn()} label="Thumbnail" />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Thumbnail"), png());
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(await screen.findByLabelText("Thumbnail")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("says why when the file is refused", async () => {
    render(
      <UploadProvider engine={engine()}>
        <UploadField purpose="thumbnail" accept="image/*" onReady={vi.fn()} label="Thumbnail" />
      </UploadProvider>,
    );
    await userEvent.upload(screen.getByLabelText("Thumbnail"), new File(["x"], "a.txt", { type: "text/plain" }), { applyAccept: false });
    expect(await screen.findByRole("alert")).toHaveTextContent(/not supported/i);
    expect(post).not.toHaveBeenCalled();
  });
});

describe("useUpload", () => {
  function Probe({ slot }: { slot: string }) {
    const upload = useUpload({ purpose: "thumbnail", accept: "image/*", slot });
    return (
      <>
        <button onClick={() => upload.start(png())}>go</button>
        <p data-testid="state">{upload.state}</p>
      </>
    );
  }
  function Page() {
    const [shown, setShown] = useState(true);
    return (
      <>
        <button onClick={() => setShown((s) => !s)}>toggle</button>
        {shown && <Probe slot="shared" />}
      </>
    );
  }

  it("keeps uploading while the screen that started it is gone, and shows it again when the screen returns", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "PROCESSING" }));
    render(
      <UploadProvider engine={engine()}>
        <Page />
      </UploadProvider>,
    );
    await userEvent.click(screen.getByText("go"));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("uploading"));
    await userEvent.click(screen.getByText("toggle")); // navigate away
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    act(() => FakeXHR.all[0].respond(200)); // the part still finishes
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/media/uploads/{id}/complete", expect.anything()));
    await userEvent.click(screen.getByText("toggle")); // and back
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent("processing"));
  });

  it("throws a clear error outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Probe slot="x" />)).toThrow(/UploadProvider/);
    spy.mockRestore();
  });

  it("stops polling when the provider unmounts", async () => {
    get.mockResolvedValue(ok({ id: "asset-1", status: "PROCESSING" }));
    const { unmount } = render(
      <UploadProvider engine={engine()}>
        <Probe slot="p" />
      </UploadProvider>,
    );
    await userEvent.click(screen.getByText("go"));
    await waitFor(() => expect(FakeXHR.all).toHaveLength(1));
    act(() => FakeXHR.all[0].respond(200));
    await waitFor(() => expect(get).toHaveBeenCalled());
    unmount();
    const seen = get.mock.calls.length;
    await new Promise((r) => setTimeout(r, 120));
    expect(get.mock.calls.length).toBe(seen);
  });
});
