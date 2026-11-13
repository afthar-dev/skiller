"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPage, DataTable, formatDateTime, prettyJson, rangeProblem, useUrlFilters, type Column } from "@/features/admin-kit";
import { useAudit, useDeadEvents, type AuditEntry, type DeadEvent } from "./queries";

/** A JSON value as indented text in a <pre>: React escapes it, so whatever a payload holds is only ever shown. */
function Json({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{prettyJson(value)}</pre>
    </div>
  );
}

const COLUMNS: Column<AuditEntry>[] = [
  { id: "time", header: "When", cell: (a) => formatDateTime(a.createdAt) },
  { id: "action", header: "Action", cell: (a) => <span className="font-medium">{a.action}</span> },
  { id: "actor", header: "Actor", cell: (a) => <span className="break-all">{a.actorId ?? "System"}</span> },
  { id: "target", header: "Target", cell: (a) => <span className="break-all">{a.targetType} {a.targetId}</span> },
  {
    id: "details",
    header: "Details",
    cell: (a) => (
      <details>
        <summary className="cursor-pointer text-sm text-link underline-offset-4 hover:underline">Show</summary>
        <div className="mt-2 flex flex-col gap-2">
          <Json label="Before" value={a.before} />
          <Json label="After" value={a.after} />
          {a.before == null && a.after == null && <p className="text-xs text-muted-foreground">No before or after recorded.</p>}
          <p className="text-xs break-all text-muted-foreground">
            ID {a.id}
            {a.ip ? ` · IP ${a.ip}` : ""}
            {a.requestId ? ` · request ${a.requestId}` : ""}
          </p>
        </div>
      </details>
    ),
  },
];

/** `/admin/audit`: what staff and the system changed, newest first, filtered by actor, target, action and date range (IST days). Filters and page live in the url. */
export function AuditLog() {
  const url = useUrlFilters(["actorId", "targetType", "targetId", "action", "from", "to"] as const);
  const query = useAudit(url.values, url.cursor);
  const [problem, setProblem] = useState("");
  return (
    <AdminPage title="Audit log" description="Every change made by staff or the system, newest first. The details are the recorded state before and after, as text.">
      <form
        key={Object.values(url.values).join("|")}
        role="search"
        aria-label="Filter the audit log"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const get = (name: string) => String(data.get(name) ?? "").trim();
          const bad = rangeProblem(get("from"), get("to"));
          setProblem(bad);
          if (bad) return;
          url.set({ actorId: get("actorId"), targetType: get("targetType"), targetId: get("targetId"), action: get("action"), from: get("from"), to: get("to") });
        }}
      >
        {(
          [
            ["actorId", "Actor id", "w-56"],
            ["targetType", "Target type", "w-44"],
            ["targetId", "Target id", "w-56"],
            ["action", "Action", "w-48"],
            ["from", "From", "w-40"],
            ["to", "To", "w-40"],
          ] as const
        ).map(([name, label, width]) => (
          <div key={name} className="flex flex-col gap-1">
            <label htmlFor={`audit-${name}`} className="text-sm font-medium">
              {label}
            </label>
            <Input id={`audit-${name}`} name={name} aria-invalid={problem && (name === "from" || name === "to") ? true : undefined} type={name === "from" || name === "to" ? "date" : "text"} defaultValue={url.values[name]} className={width} maxLength={100} />
          </div>
        ))}
        <Button type="submit">Filter</Button>
        {problem && (
          <p role="alert" className="w-full text-sm text-error">
            {problem}
          </p>
        )}
      </form>
      <DataTable
        label="Audit log"
        columns={COLUMNS}
        rowKey={(a) => a.id}
        query={query}
        cursor={url.cursor}
        onCursor={url.setCursor}
        empty={{ title: "Nothing recorded yet" }}
        filtered={url.active > 0}
        onClear={url.clear}
      />
    </AdminPage>
  );
}

const DEAD_COLUMNS: Column<DeadEvent>[] = [
  { id: "type", header: "Event", cell: (e) => <span className="font-medium">{e.type}</span> },
  { id: "dead", header: "Gave up", cell: (e) => formatDateTime(e.deadAt) },
  { id: "attempts", header: "Attempts", cell: (e) => e.attempts },
  { id: "error", header: "Last error", cell: (e) => <span className="break-words">{e.lastError ?? "—"}</span> },
  {
    id: "payload",
    header: "Payload",
    cell: (e) => (
      <details>
        <summary className="cursor-pointer text-sm text-link underline-offset-4 hover:underline">Show</summary>
        <div className="mt-2">
          <Json label="Payload" value={e.payload} />
          <p className="mt-2 text-xs break-all text-muted-foreground">ID {e.id} · created {formatDateTime(e.createdAt)}</p>
        </div>
      </details>
    ),
  },
];

/** `/admin/outbox`: background events the system gave up on, for engineers to look at. Read only. */
export function DeadOutbox() {
  const url = useUrlFilters([] as const);
  const query = useDeadEvents(url.cursor);
  return (
    <AdminPage title="Dead outbox events" description="Events the system tried to deliver and gave up on. Nothing here can be changed from the app.">
      <DataTable
        label="Dead events"
        columns={DEAD_COLUMNS}
        rowKey={(e) => e.id}
        query={query}
        cursor={url.cursor}
        onCursor={url.setCursor}
        empty={{ title: "No dead events", hint: "Every event was delivered." }}
      />
    </AdminPage>
  );
}
