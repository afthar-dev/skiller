import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable } from "./data-table";

// A tiny router: push changes the url the hooks read, as the real one does.
let url = "/admin/users";
const listeners = new Set<() => void>();
const push = vi.fn((next: string) => {
  url = next;
  listeners.forEach((l) => l());
});
vi.mock("next/navigation", async () => {
  const react = await import("react");
  const useTick = () => {
    const [, set] = react.useState(0);
    react.useEffect(() => {
      const l = () => set((n) => n + 1);
      listeners.add(l);
      return () => void listeners.delete(l);
    }, []);
  };
  return {
    useRouter: () => ({ push }),
    usePathname: () => url.split("?")[0],
    useSearchParams: () => {
      useTick();
      return new URLSearchParams(url.split("?")[1] ?? "");
    },
  };
});
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn() }) }));

import { oneOf, useUrlFilters } from "./use-url-filters";

beforeEach(() => {
  url = "/admin/users";
  push.mockClear();
});

describe("useUrlFilters", () => {
  it("reads filters and cursor from the url, with empty strings for the rest", () => {
    url = "/admin/users?q=ada&status=SUSPENDED&cursor=abc&tab=x";
    const { result } = renderHook(() => useUrlFilters(["q", "status", "role"] as const));
    expect(result.current.values).toEqual({ q: "ada", status: "SUSPENDED", role: "" });
    expect(result.current.cursor).toBe("abc");
    expect(result.current.active).toBe(2);
  });

  it("round-trips: what is set comes back from the url, other parameters survive, and empty values leave the url", () => {
    url = "/admin/users?tab=x";
    const { result } = renderHook(() => useUrlFilters(["q", "status"] as const));
    act(() => result.current.set({ q: "ada", status: "ACTIVE" }));
    expect(url).toBe("/admin/users?tab=x&q=ada&status=ACTIVE");
    expect(result.current.values).toEqual({ q: "ada", status: "ACTIVE" });
    act(() => result.current.set({ q: "" }));
    expect(url).toBe("/admin/users?tab=x&status=ACTIVE");
    act(() => result.current.clear());
    expect(url).toBe("/admin/users?tab=x");
  });

  it("drops the cursor whenever a filter changes, and keeps filters when only the cursor moves", () => {
    url = "/admin/users?q=ada&cursor=page2";
    const { result } = renderHook(() => useUrlFilters(["q", "status"] as const));
    act(() => result.current.set({ status: "SUSPENDED" }));
    expect(url).toBe("/admin/users?q=ada&status=SUSPENDED");
    expect(result.current.cursor).toBe("");
    act(() => result.current.setCursor("page3"));
    expect(url).toBe("/admin/users?q=ada&status=SUSPENDED&cursor=page3");
    act(() => result.current.setCursor(""));
    expect(url).toBe("/admin/users?q=ada&status=SUSPENDED");
  });

  it("keeps the cursor for a parameter that is not a filter", () => {
    url = "/admin/courses/review?cursor=c5";
    const { result } = renderHook(() => useUrlFilters(["course"] as const));
    act(() => result.current.set({ course: "intro" }, { keepCursor: true }));
    expect(url).toBe("/admin/courses/review?cursor=c5&course=intro");
  });

  it("makes each change a history entry so back and forward work", () => {
    const { result } = renderHook(() => useUrlFilters(["q"] as const));
    act(() => result.current.set({ q: "a" }));
    act(() => result.current.set({ q: "b" }));
    expect(push).toHaveBeenCalledTimes(2);
  });

  it("oneOf keeps a known value and blanks a hand-edited one", () => {
    expect(oneOf("ACTIVE", ["ACTIVE", "SUSPENDED"])).toBe("ACTIVE");
    expect(oneOf("nope", ["ACTIVE", "SUSPENDED"])).toBe("");
  });
});

describe("DataTable with url filters", () => {
  type Row = { id: string; name: string };
  function Page({ pages }: { pages: Record<string, { items: Row[]; nextCursor: string | null }> }) {
    const f = useUrlFilters(["q"] as const);
    const data = pages[`${f.values.q}|${f.cursor}`];
    return (
      <>
        <button onClick={() => f.set({ q: "b" })}>filter</button>
        <DataTable<Row>
          label="Things"
          columns={[{ id: "n", header: "Name", cell: (r) => r.name }]}
          rowKey={(r) => r.id}
          query={{ data, isPending: false, error: null, refetch: () => undefined }}
          cursor={f.cursor}
          onCursor={f.setCursor}
          empty={{ title: "Nothing" }}
          filtered={f.active > 0}
          onClear={f.clear}
        />
      </>
    );
  }

  it("back and forward re-render the list the url names, with the earlier filter and cursor", async () => {
    const pages = {
      "|": { items: [{ id: "1", name: "first" }], nextCursor: "c2" },
      "|c2": { items: [{ id: "2", name: "second" }], nextCursor: null },
      "b|": { items: [{ id: "3", name: "filtered" }], nextCursor: null },
    };
    render(<Page pages={pages} />);
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    await userEvent.click(screen.getByRole("button", { name: "filter" }));
    expect(screen.getByText("filtered")).toBeInTheDocument();
    // The browser's Back restores an earlier url without calling push.
    const popTo = (next: string) =>
      act(() => {
        url = next;
        listeners.forEach((l) => l());
      });
    popTo("/admin/users?cursor=c2");
    expect(screen.getByText("second")).toBeInTheDocument();
    expect(screen.queryByText("filtered")).not.toBeInTheDocument();
    popTo("/admin/users");
    expect(screen.getByText("first")).toBeInTheDocument();
    popTo("/admin/users?q=b");
    expect(screen.getByText("filtered")).toBeInTheDocument();
    expect(screen.queryByText("first")).not.toBeInTheDocument();
  });

  it("moves with the API cursor, and a filter change returns to the first page of the new filter", async () => {
    const pages = {
      "|": { items: [{ id: "1", name: "first" }], nextCursor: "c2" },
      "|c2": { items: [{ id: "2", name: "second" }], nextCursor: null },
      "b|": { items: [{ id: "3", name: "filtered" }], nextCursor: null },
    };
    render(<Page pages={pages} />);
    expect(screen.getByText("first")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(url).toBe("/admin/users?cursor=c2");
    expect(screen.getByText("second")).toBeInTheDocument();
    expect(screen.queryByText("first")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "filter" }));
    expect(url).toBe("/admin/users?q=b");
    expect(screen.getByText("filtered")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "First page" })).not.toBeInTheDocument();
  });
});
