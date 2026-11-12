import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...a: unknown[]) => post(...a) } };
});

import { REPORT_REASONS, ReportDialog } from "./report-dialog";

beforeEach(() => post.mockReset());
const open = () => render(<ReportDialog open onOpenChange={() => undefined} target={{ type: "REEL", id: "r1" }} subject="this reel" />);

describe("ReportDialog", () => {
  it("offers exactly the reasons the API accepts", () => {
    const spec = JSON.parse(readFileSync("contract/openapi.json", "utf8"));
    const accepted: string[] = spec.paths["/v1/reports"].post.requestBody.content["application/json"].schema.properties.reason.enum;
    expect(Object.keys(REPORT_REASONS).sort()).toEqual([...accepted].sort());
    open();
    expect(screen.getAllByRole("radio")).toHaveLength(accepted.length);
  });

  it("needs a reason, then sends the report once even when the button is pressed again", async () => {
    let answer!: (v: unknown) => void;
    post.mockReturnValue(new Promise((r) => (answer = r)));
    open();
    const send = screen.getByRole("button", { name: "Send report" });
    expect(send).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "Spam or misleading" }));
    await userEvent.type(screen.getByRole("textbox"), "  looks like a scam  ");
    await userEvent.click(send);
    await userEvent.click(screen.getByRole("button", { name: "Sending" }));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/reports", { body: { targetType: "REEL", targetId: "r1", reason: "SPAM", note: "looks like a scam" } });
    answer({ data: { id: "rep1", reported: true }, response: { status: 201 } });
    expect(await screen.findByText("Thanks for telling us")).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("reports a comment and leaves out an empty note", async () => {
    post.mockResolvedValue({ data: { id: "rep1", reported: true }, response: { status: 200 } });
    render(<ReportDialog open onOpenChange={() => undefined} target={{ type: "REEL_COMMENT", id: "c1" }} subject="this comment" />);
    await userEvent.click(screen.getByRole("radio", { name: "Harassment or bullying" }));
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(post).toHaveBeenCalledWith("/v1/reports", { body: { targetType: "REEL_COMMENT", targetId: "c1", reason: "HARASSMENT" } });
  });

  it("shows a failure and lets the member try again", async () => {
    post.mockResolvedValueOnce({ error: { error: { code: "RATE_LIMITED", message: "m", details: null }, requestId: "r" }, response: { status: 429 } });
    post.mockResolvedValueOnce({ data: { id: "rep1", reported: true }, response: { status: 201 } });
    open();
    await userEvent.click(screen.getByRole("radio", { name: "Something else" }));
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many attempts/i);
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    await waitFor(() => expect(screen.getByText("Thanks for telling us")).toBeInTheDocument());
    expect(post).toHaveBeenCalledTimes(2);
  });
});
