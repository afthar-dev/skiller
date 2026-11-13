"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPage, DataTable, StatusChip, filterControl, formatDate, humanize, oneOf, useUrlFilters, type Column } from "@/features/admin-kit";
import { MIN_SEARCH, USER_STATUSES, useAdminUsers, type AdminUserRow, type UserFilters } from "./queries";

const COLUMNS: Column<AdminUserRow>[] = [
  {
    id: "user",
    header: "User",
    cell: (u) => (
      <div className="flex min-w-0 flex-col">
        <Link href={`/admin/users/${u.id}`} className="font-medium text-link underline-offset-4 hover:underline">
          {u.displayName ?? u.email}
        </Link>
        <span className="truncate text-xs text-muted-foreground">
          {u.handle ? `@${u.handle} · ` : ""}
          {u.email}
        </span>
      </div>
    ),
  },
  { id: "status", header: "Status", cell: (u) => <StatusChip status={u.status} /> },
  { id: "roles", header: "Roles", cell: (u) => (u.roles.length ? u.roles.join(", ") : "—") },
  { id: "joined", header: "Joined", cell: (u) => formatDate(u.createdAt) },
];

/** `/admin/users`: search by name, handle or email, filter by status and role. Filters and page live in the url. */
export function UsersList() {
  const url = useUrlFilters(["q", "status", "role"] as const);
  const filters: UserFilters = { q: url.values.q, status: oneOf(url.values.status, USER_STATUSES), role: url.values.role };
  const query = useAdminUsers(filters, url.cursor);
  const tooShort = filters.q.trim() !== "" && filters.q.trim().length < MIN_SEARCH;

  return (
    <AdminPage title="Users" description="Find a member to review their account, roles and sessions.">
      <form
        // Re-created when the url changes (back, forward, clear) so the boxes always show what the url says.
        key={`${filters.q}|${filters.role}`}
        role="search"
        aria-label="Filter users"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          url.set({ q: String(data.get("q") ?? "").trim(), role: String(data.get("role") ?? "").trim() });
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="user-q" className="text-sm font-medium">
            Search
          </label>
          <Input id="user-q" name="q" defaultValue={filters.q} placeholder="Name, handle or email" className="w-64" maxLength={100} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="user-role" className="text-sm font-medium">
            Role key
          </label>
          <Input id="user-role" name="role" defaultValue={filters.role} className="w-44" maxLength={100} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="user-status" className="text-sm font-medium">
            Status
          </label>
          <select id="user-status" className={filterControl} value={filters.status} onChange={(e) => url.set({ status: e.target.value })}>
            <option value="">Any status</option>
            {USER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit">Search</Button>
      </form>
      {tooShort && <p className="text-sm text-muted-foreground">Type at least {MIN_SEARCH} characters to search.</p>}

      <DataTable
        label="Users"
        columns={COLUMNS}
        rowKey={(u) => u.id}
        query={query}
        cursor={url.cursor}
        onCursor={url.setCursor}
        empty={{ title: "No users yet" }}
        filtered={url.active > 0}
        onClear={url.clear}
      />
    </AdminPage>
  );
}
