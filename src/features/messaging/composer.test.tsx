import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { Composer } from "./composer";
import { NOT_ALLOWED_TEXT } from "./errors";

const apiFail = (status: number, code: string, message: string, details: unknown = null) => new ApiError({ status, code, message, details });
const box = () => screen.getByRole("textbox", { name: "Message" });

describe("Composer", () => {
  it("counts characters against the 4,000 limit and turns Send off beyond it", async () => {
    const onSend = vi.fn();
    render(<Composer onSend={onSend} />);
    expect(screen.getByText("0 / 4,000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send/ })).toBeDisabled();
    await userEvent.click(box());
    await userEvent.paste("a".repeat(4001));
    expect(screen.getByText(/4,001 \/ 4,000/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Send/ })).toBeDisabled();
    await userEvent.clear(box());
    await userEvent.paste("a".repeat(4000));
    expect(screen.getByRole("button", { name: /Send/ })).toBeEnabled();
  });

  it("sends the text, clears the box and sends nothing for blank text", async () => {
    const onSend = vi.fn().mockResolvedValue({});
    render(<Composer onSend={onSend} />);
    await userEvent.type(box(), "   ");
    expect(screen.getByRole("button", { name: /Send/ })).toBeDisabled();
    await userEvent.clear(box());
    await userEvent.type(box(), "hello");
    await userEvent.click(screen.getByRole("button", { name: /Send/ }));
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(onSend).toHaveBeenCalledExactlyOnceWith("hello");
  });

  it("keeps the text on failure and offers Retry, which sends the same text", async () => {
    const onSend = vi.fn().mockRejectedValueOnce(apiFail(500, "INTERNAL", "boom")).mockResolvedValueOnce({});
    render(<Composer onSend={onSend} />);
    await userEvent.type(box(), "hello there");
    await userEvent.click(screen.getByRole("button", { name: /Send/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Your message is still here/);
    expect(box()).toHaveValue("hello there");
    await userEvent.click(screen.getByRole("button", { name: /Retry/ }));
    await waitFor(() => expect(box()).toHaveValue(""));
    expect(onSend).toHaveBeenCalledTimes(2);
    expect(onSend).toHaveBeenLastCalledWith("hello there");
  });

  it("shows the API's own words on a 429", async () => {
    const onSend = vi.fn().mockRejectedValue(apiFail(429, "RATE_LIMITED", "You can send 60 messages an hour. Try again in 12 minutes.", { retryAfterSec: 720 }));
    render(<Composer onSend={onSend} />);
    await userEvent.type(box(), "hi");
    await userEvent.click(screen.getByRole("button", { name: /Send/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can send 60 messages an hour. Try again in 12 minutes.");
  });

  it("says one neutral thing for MESSAGING_NOT_ALLOWED and turns the box off", async () => {
    const onSend = vi.fn().mockRejectedValue(apiFail(403, "MESSAGING_NOT_ALLOWED", "You are blocked by this person"));
    render(<Composer onSend={onSend} />);
    await userEvent.type(box(), "hi");
    await userEvent.click(screen.getByRole("button", { name: /Send/ }));
    expect(await screen.findByRole("status")).toHaveTextContent(NOT_ALLOWED_TEXT);
    expect(screen.queryByText(/blocked/i)).not.toBeInTheDocument();
    expect(box()).toBeDisabled();
    expect(screen.getByRole("button", { name: /Send/ })).toBeDisabled();
  });

  it("is off, with the reason, when the screen says so", () => {
    render(<Composer onSend={vi.fn()} disabledText="You blocked @grace." />);
    expect(box()).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("You blocked @grace.");
  });

  it("sends once on a double click", async () => {
    let release!: () => void;
    const onSend = vi.fn().mockReturnValue(new Promise<void>((r) => (release = r)));
    render(<Composer onSend={onSend} />);
    await userEvent.type(box(), "hi");
    const send = screen.getByRole("button", { name: /Send/ });
    await userEvent.dblClick(send);
    expect(onSend).toHaveBeenCalledTimes(1);
    release();
    await waitFor(() => expect(box()).toHaveValue(""));
  });
});
