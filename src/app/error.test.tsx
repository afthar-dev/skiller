import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const setTag = vi.fn();
const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({
  withScope: (fn: (scope: { setTag: typeof setTag }) => void) => fn({ setTag }),
  captureException: (...args: unknown[]) => captureException(...args),
}));

import GlobalError from "./global-error";
import ErrorPage from "./error";

class Failed extends Error {
  requestId = "req_77";
}

describe("error boundaries", () => {
  beforeEach(() => {
    setTag.mockClear();
    captureException.mockClear();
  });

  it("report an API failure with its requestId tag and show it as the reference", () => {
    const error = new Failed("boom");
    render(<ErrorPage error={error} reset={() => {}} />);
    expect(setTag).toHaveBeenCalledWith("requestId", "req_77");
    expect(captureException).toHaveBeenCalledWith(error);
    expect(screen.getByText("Reference: req_77")).toBeInTheDocument();
  });

  it("report the digest of a server error, and the root boundary does the same", () => {
    const error = Object.assign(new Error("server"), { digest: "d123" });
    render(<ErrorPage error={error} reset={() => {}} />);
    expect(setTag).toHaveBeenCalledWith("digest", "d123");
    expect(setTag).not.toHaveBeenCalledWith("requestId", expect.anything());
    captureException.mockClear();
    render(<GlobalError error={error} reset={() => {}} />, { container: document.documentElement });
    expect(captureException).toHaveBeenCalledWith(error);
  });
});
