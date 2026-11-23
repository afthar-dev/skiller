import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDocument } from "./open-document";

/** What browsers do: the `noopener` feature makes window.open return null even though the tab opened; a blocked pop-up is also null. */
function browserOpen(blocked: boolean) {
  const tab = { opener: "us" as unknown };
  const fn = vi.fn((_url?: string | URL, _target?: string, features?: string) => (blocked || /noopener/.test(features ?? "") ? null : (tab as unknown as Window)));
  return { fn, tab };
}

describe("openDocument", () => {
  const assign = vi.fn();
  beforeEach(() => {
    assign.mockClear();
    vi.stubGlobal("location", { ...window.location, assign });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens a new tab and leaves this one alone, with the opener cut", () => {
    const { fn, tab } = browserOpen(false);
    vi.spyOn(window, "open").mockImplementation(fn);
    openDocument("https://files.example/a.pdf");
    expect(fn).toHaveBeenCalledWith("https://files.example/a.pdf", "_blank");
    expect(tab.opener).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it("goes there in this tab only when the pop-up was blocked", () => {
    const { fn } = browserOpen(true);
    vi.spyOn(window, "open").mockImplementation(fn);
    openDocument("https://files.example/a.pdf");
    expect(assign).toHaveBeenCalledWith("https://files.example/a.pdf");
  });
});
