import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";

const reload = vi.fn();
let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload, me: { permissions } }) }));

import { ConfirmDialog } from "./confirm-dialog";
import { DataTable } from "./data-table";
import { PermissionGate } from "./permission-gate";
import { StatusChip, toneOf } from "./status-chip";

beforeEach(() => {
  reload.mockReset();
  permissions = [];
});

const table = (query: Partial<Parameters<typeof DataTable<{ id: string }>>[0]["query"]>) => (
  <DataTable<{ id: string }>
    label="Things"
    columns={[{ id: "id", header: "Id", cell: (r) => r.id }]}
    rowKey={(r) => r.id}
    query={{ isPending: false, error: null, refetch: () => undefined, ...query }}
    cursor=""
    onCursor={() => undefined}
    empty={{ title: "No things", hint: "Add one." }}
  />
);

describe("DataTable states", () => {
  it("shows the no-access state for a 403, no rows, and re-reads the session once", async () => {
    const error = new ApiError({ status: 403, code: "FORBIDDEN", message: "no" });
    const { rerender } = render(table({ error, data: undefined }));
    expect(screen.getByText("You don't have access")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    rerender(table({ error, data: undefined }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("shows the usual error with Retry for other failures", async () => {
    const refetch = vi.fn();
    render(table({ error: new ApiError({ status: 500, code: "INTERNAL", message: "x" }), refetch }));
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("shows loading, then the empty state", () => {
    const { rerender } = render(table({ isPending: true }));
    expect(screen.getByRole("status")).toHaveTextContent(/loading/i);
    rerender(table({ data: { items: [], nextCursor: null } }));
    expect(screen.getByText("No things")).toBeInTheDocument();
  });

  it("shows rows with column labels for the phone card layout", () => {
    render(table({ data: { items: [{ id: "a1" }], nextCursor: null } }));
    expect(screen.getByRole("table", { name: "Things" })).toBeInTheDocument();
    expect(screen.getByText("a1")).toHaveAttribute("data-label", "Id");
  });
});

describe("PermissionGate", () => {
  it("shows children only with the permission, or any of several", () => {
    permissions = ["user.view"];
    render(
      <>
        <PermissionGate permission="user.view"><i>a</i></PermissionGate>
        <PermissionGate permission="user.suspend"><i>b</i></PermissionGate>
        <PermissionGate anyOf={["x", "user.view"]}><i>c</i></PermissionGate>
        <PermissionGate permission="nope" fallback={<i>d</i>}>z</PermissionGate>
        <PermissionGate permission="nope" page>
          z
        </PermissionGate>
      </>,
    );
    expect(screen.getByText("a")).toBeInTheDocument();
    expect(screen.queryByText("b")).not.toBeInTheDocument();
    expect(screen.getByText("c")).toBeInTheDocument();
    expect(screen.getByText("d")).toBeInTheDocument();
    expect(screen.getByText("You don't have access")).toBeInTheDocument();
  });
});

describe("ConfirmDialog", () => {
  it("keeps Confirm off until a required reason is typed, and sends the reason trimmed, once", async () => {
    let finish!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Suspend?" confirmLabel="Suspend" reason={{ label: "Reason", required: true }} onConfirm={onConfirm} />);
    const button = screen.getByRole("button", { name: "Suspend" });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Reason"), "   ");
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Reason"), " spam ring ");
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("button", { name: "Working" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("spam ring");
    finish();
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it("stays open with the API's sentence when the action fails, and can be tried again", async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ status: 409, code: "ROLE_IN_USE", message: "The role is still held by 3 people" }))
      .mockResolvedValueOnce(undefined);
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Delete?" confirmLabel="Delete" destructive onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The role is still held by 3 people");
    expect(onOpenChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });

  it("an optional reason is not required", async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<ConfirmDialog open onOpenChange={() => undefined} title="Go?" confirmLabel="Go" reason={{ label: "Note" }} onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(onConfirm).toHaveBeenCalledWith("");
  });
});

describe("StatusChip", () => {
  it("labels with text and picks a tone from the API word", () => {
    render(<StatusChip status="IN_REVIEW" />);
    expect(screen.getByText("In review")).toBeInTheDocument();
    expect(toneOf("SUSPENDED")).toBe("bad");
    expect(toneOf("ACTIVE")).toBe("good");
    expect(toneOf("something_new")).toBe("neutral");
  });
});
