import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...args: unknown[]) => post(...args) }, setStepUpHandler: vi.fn() };
});

import { StepUpDialog, requestStepUp } from "./step-up-dialog";

const fail = (status: number, code: string) => ({
  error: { error: { code, message: "m", details: null }, requestId: "r" },
  response: { status },
});

beforeEach(() => {
  post.mockReset();
});

describe("StepUpDialog", () => {
  it("requests a code, verifies it and resolves true", async () => {
    post.mockImplementation(async (path: string) => 
      path.endsWith("/request")
        ? { data: { challengeId: "s1" }, response: { status: 202 } }
        : { data: undefined, response: { status: 204 } },
    );
    render(<StepUpDialog />);
    let result!: Promise<boolean>;
    act(() => {
      result = requestStepUp();
    });
    const input = await screen.findByLabelText(/6.digit code/i);
    expect(post).toHaveBeenCalledWith("/v1/auth/step-up/request");
    await userEvent.click(input);
    await userEvent.paste("654321");
    await expect(result).resolves.toBe(true);
    expect(post).toHaveBeenCalledWith("/v1/auth/step-up/verify", { body: { challengeId: "s1", code: "654321" } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("a wrong code (400) shows an error and keeps the dialog open", async () => {
    post.mockImplementation(async (path: string) => 
      path.endsWith("/request") ? { data: { challengeId: "s1" }, response: { status: 202 } } : fail(400, "OTP_INVALID"),
    );
    render(<StepUpDialog />);
    act(() => void requestStepUp());
    const input = await screen.findByLabelText(/6.digit code/i);
    await userEvent.click(input);
    await userEvent.paste("111111");
    expect(await screen.findByRole("alert")).toHaveTextContent(/not correct/i);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it.each([
    [400, "OTP_EXPIRED", /expired/i],
    [429, "OTP_LOCKED", /too many wrong codes/i],
  ])("a dead code (%s %s) offers a new one instead of leaving only Cancel", async (status, code, text) => {
    let requests = 0;
    post.mockImplementation(async (path: string) =>
      path.endsWith("/request") ? { data: { challengeId: `s${++requests}` }, response: { status: 202 } } : fail(status, code),
    );
    render(<StepUpDialog />);
    act(() => void requestStepUp());
    const input = await screen.findByLabelText(/6.digit code/i);
    await userEvent.click(input);
    await userEvent.paste("111111");
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    const again = await screen.findByRole("button", { name: /send code again/i });
    await userEvent.click(again);
    expect(await screen.findByLabelText(/6.digit code/i)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(requests).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
  });

  it("cancel resolves false", async () => {
    post.mockResolvedValue({ data: { challengeId: "s1" }, response: { status: 202 } });
    render(<StepUpDialog />);
    let result!: Promise<boolean>;
    act(() => {
      result = requestStepUp();
    });
    await screen.findByLabelText(/6.digit code/i);
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    await expect(result).resolves.toBe(false);
  });

  it("reopens clean after a cancel: no old error, no old digits", async () => {
    post.mockImplementation(async (path: string) =>
      path.endsWith("/request") ? { data: { challengeId: "s1" }, response: { status: 202 } } : fail(400, "OTP_INVALID"),
    );
    render(<StepUpDialog />);
    act(() => void requestStepUp());
    const input = await screen.findByLabelText(/6.digit code/i);
    await userEvent.click(input);
    await userEvent.paste("111111");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    act(() => void requestStepUp());
    await screen.findByLabelText(/6.digit code/i);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
  });

  it("concurrent requests share one dialog and one code request", async () => {
    post.mockResolvedValue({ data: { challengeId: "s1" }, response: { status: 202 } });
    render(<StepUpDialog />);
    let a!: Promise<boolean>, b!: Promise<boolean>;
    act(() => {
      a = requestStepUp();
      b = requestStepUp();
    });
    await screen.findByLabelText(/6.digit code/i);
    await userEvent.click(screen.getByRole("button", { name: /cancel/i }));
    await expect(Promise.all([a, b])).resolves.toEqual([false, false]);
    expect(post.mock.calls.filter(([p]) => String(p).endsWith("/request"))).toHaveLength(1);
  });
});
