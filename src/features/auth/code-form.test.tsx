import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...args: unknown[]) => post(...args) } };
});

import { CodeForm } from "./code-form";

const ok = { data: { accessToken: "tok", user: { id: "u1", email: "a@b.co", isNew: false } }, response: { status: 200 } };
const fail = (status: number, code: string) => ({
  error: { error: { code, message: "m", details: null }, requestId: "r" },
  response: { status },
});

function setup() {
  const onVerified = vi.fn();
  render(<CodeForm email="a@b.co" challengeId="c1" onVerified={onVerified} onChallenge={vi.fn()} />);
  return { onVerified };
}

beforeEach(() => {
  post.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("CodeForm", () => {
  it("pasting a 6 digit code fills every box and submits", async () => {
    post.mockResolvedValue(ok);
    const { onVerified } = setup();
    const input = screen.getByLabelText(/6.digit code/i);
    await userEvent.click(input);
    await userEvent.paste("123456");
    await waitFor(() => expect(onVerified).toHaveBeenCalledTimes(1));
    expect(post).toHaveBeenCalledWith("/v1/auth/otp/verify", { body: { challengeId: "c1", code: "123456" } });
    expect(onVerified.mock.calls[0][0]).toMatchObject({ accessToken: "tok", user: { isNew: false } });
  });

  it("a wrong code shows an error, clears the boxes and focuses the first", async () => {
    post.mockResolvedValue(fail(401, "OTP_INVALID"));
    const { onVerified } = setup();
    const input = screen.getByLabelText(/6.digit code/i) as HTMLInputElement;
    await userEvent.click(input);
    await userEvent.paste("000000");
    expect(await screen.findByRole("alert")).toHaveTextContent(/not correct/i);
    expect(input.value).toBe("");
    expect(input).toHaveFocus();
    expect(onVerified).not.toHaveBeenCalled();
  });

  it.each([
    [400, "OTP_EXPIRED", /expired/i],
    [429, "OTP_LOCKED", /too many wrong codes/i],
  ])("a dead code (%s %s) says to request a new one and lets Resend work at once", async (status, code, text) => {
    post.mockResolvedValue(fail(status, code));
    setup();
    expect(screen.getByRole("button", { name: /resend/i })).toBeDisabled();
    const input = screen.getByLabelText(/6.digit code/i);
    await userEvent.click(input);
    await userEvent.paste("123456");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent(/new code/i);
    expect(screen.getByRole("button", { name: "Resend code" })).toBeEnabled();
  });

  it("disables Resend for 30 seconds, then a rate limit shows the friendly message", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    post.mockResolvedValue(fail(429, "RATE_LIMITED"));
    setup();
    expect(screen.getByRole("button", { name: /resend/i })).toBeDisabled();
    act(() => void vi.advanceTimersByTime(29_000));
    expect(screen.getByRole("button", { name: /resend/i })).toBeDisabled();
    act(() => void vi.advanceTimersByTime(1_500));
    const enabled = screen.getByRole("button", { name: /resend/i });
    expect(enabled).toBeEnabled();
    fireEvent.click(enabled);
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many attempts/i);
    expect(post).toHaveBeenCalledWith("/v1/auth/otp/request", { body: { email: "a@b.co" } });
  });

  it("a successful resend swaps in the new challenge and restarts the cooldown", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onChallenge = vi.fn();
    post.mockResolvedValue({ data: { challengeId: "c2", expiresAt: "2026-01-01T00:00:00Z" }, response: { status: 202 } });
    render(<CodeForm email="a@b.co" challengeId="c1" onVerified={vi.fn()} onChallenge={onChallenge} />);
    act(() => void vi.advanceTimersByTime(30_500));
    fireEvent.click(screen.getByRole("button", { name: /resend/i }));
    await waitFor(() => expect(onChallenge).toHaveBeenCalledWith("c2"));
    expect(screen.getByRole("button", { name: /resend/i })).toBeDisabled();
  });
});
