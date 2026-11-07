"use client";

import { Laptop } from "lucide-react";
import { useState } from "react";
import { ErrorState, Empty, Loading, NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { ApiError, friendlyMessage } from "@/lib/api";
import { useRevokeOthers, useRevokeSession, useSessions } from "./queries";

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });
const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : when.format(d);
};

/** Devices signed in to the account. Revoking the one you are using signs you out. */
export function SessionsList() {
  const { signOut } = useSession();
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const revokeOthers = useRevokeOthers();
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (sessions.isPending) return <Loading label="Loading your devices" />;
  if (sessions.isError) {
    if (sessions.error instanceof ApiError && sessions.error.status === 403) return <NoAccess />;
    return <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />;
  }
  const items = sessions.data.items;
  if (items.length === 0) return <Empty title="No active sessions" />;
  const others = items.filter((s) => !s.current);

  async function onRevoke(id: string, current: boolean) {
    setMessage(null);
    setBusyId(id);
    try {
      await revoke.mutateAsync(id);
      if (current) await signOut();
    } catch (e) {
      setMessage(friendlyMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function onRevokeOthers() {
    setMessage(null);
    try {
      await revokeOthers.mutateAsync();
    } catch (e) {
      setMessage(friendlyMessage(e));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {items.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-4">
            <Laptop className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0 flex-1 basis-48">
              <p className="flex flex-wrap items-center gap-2 font-semibold break-words">
                <span>{s.userAgent}</span>
                {s.current && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">This device</span>}
              </p>
              <p className="text-sm text-muted-foreground">
                {s.ip} · Last active {fmt(s.lastUsedAt)}
              </p>
              <p className="text-sm text-muted-foreground">Signed in {fmt(s.createdAt)}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busyId === s.id}
              aria-label={s.current ? "Sign out of this device" : `Revoke session on ${s.userAgent}`}
              onClick={() => void onRevoke(s.id, s.current)}
            >
              {s.current ? "Sign out" : "Revoke"}
            </Button>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <Button type="button" variant="outline" className="h-11 self-start" disabled={revokeOthers.isPending} onClick={() => void onRevokeOthers()}>
          Sign out other devices
        </Button>
      )}
    </div>
  );
}
