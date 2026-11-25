import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UploadEngine } from "./engine";
import { emitSessionEnded } from "@/features/auth/session-events";
import { UploadProvider } from "./provider";

const beforeUnload = () => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
};

describe("UploadProvider", () => {
  it("asks before the tab is closed while a file is being sent, and stops asking once nothing is", () => {
    const engine = new UploadEngine();
    render(<UploadProvider engine={engine}>x</UploadProvider>);
    expect(beforeUnload().defaultPrevented).toBe(false);

    act(() => engine.store.set("lesson-1-video", { state: "uploading", progress: 0.3 }));
    expect(beforeUnload().defaultPrevented).toBe(true);

    act(() => engine.store.set("lesson-1-video", { state: "processing", progress: 1 }));
    expect(beforeUnload().defaultPrevented).toBe(false);

    act(() => engine.store.set("a", { state: "uploading" }));
    act(() => engine.store.reset("a"));
    expect(beforeUnload().defaultPrevented).toBe(false);
  });

  it("forgets every slot and stops the work when a session ends, so the next member starts clean", () => {
    const engine = new UploadEngine();
    render(<UploadProvider engine={engine}>x</UploadProvider>);
    act(() => engine.store.set("studio-new-reel", { state: "ready", progress: 1, assetId: "a1" }));
    act(() => engine.store.set("lesson-1-video", { state: "uploading", progress: 0.3 }));
    act(() => emitSessionEnded());
    expect(engine.store.get("studio-new-reel").state).toBe("idle");
    expect(engine.store.get("lesson-1-video").state).toBe("idle");
    expect(beforeUnload().defaultPrevented).toBe(false);
  });

  it("removes its listener when it unmounts", () => {
    const engine = new UploadEngine();
    const { unmount } = render(<UploadProvider engine={engine}>x</UploadProvider>);
    act(() => engine.store.set("s", { state: "uploading" }));
    unmount();
    expect(beforeUnload().defaultPrevented).toBe(false);
  });
});
