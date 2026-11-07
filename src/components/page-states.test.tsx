import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { Empty, ErrorState, Loading, NoAccess } from "./page-states";

describe("page states", () => {
  it("Loading has role=status", () => {
    render(<Loading />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("Loading shows a custom label", () => {
    render(<Loading label="Fetching jobs" />);
    expect(screen.getByRole("status")).toHaveTextContent("Fetching jobs");
  });

  it("ErrorState shows a friendly message and the requestId", () => {
    render(<ErrorState error={Object.assign(new Error("boom"), { requestId: "req_123" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole("alert")).not.toHaveTextContent("boom");
    expect(screen.getByRole("alert")).toHaveTextContent("req_123");
  });

  it("ErrorState uses the friendly message for known api errors", () => {
    render(<ErrorState error={new ApiError({ status: 429, code: "RATE_LIMITED", message: "raw" })} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/too many attempts/i);
  });

  it("ErrorState Retry button calls onRetry", async () => {
    const onRetry = vi.fn();
    render(<ErrorState error={new Error("x")} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("ErrorState hides Retry without onRetry", () => {
    render(<ErrorState error={new Error("x")} />);
    expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
  });

  it("Empty shows title, hint and action", () => {
    render(<Empty title="Nothing here" hint="Add one" action={<button>Add</button>} />);
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("Add one")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });

  it("NoAccess explains the user lacks permission", () => {
    render(<NoAccess />);
    expect(screen.getByText(/don.t have access/i)).toBeInTheDocument();
  });
});
