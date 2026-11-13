"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, ConfirmDialog, PermissionGate, StatusChip, adminMessage, filterControl, isForbidden, formatDateTime, usePermissions } from "@/features/admin-kit";
import { useRoles } from "@/features/admin-roles";
import {
  useAdminUser,
  useGrantRole,
  useRevokeRole,
  useRevokeSessions,
  useSuspendUser,
  useUnsuspendUser,
  type AdminUserDetail,
} from "./queries";

type Confirm = { kind: "suspend" } | { kind: "unsuspend" } | { kind: "sessions" } | { kind: "role"; grantId: string; roleKey: string };

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="flex flex-col gap-3 rounded-xl border border-border p-4">
    <h2 className="font-display text-lg font-bold">{title}</h2>
    {children}
  </section>
);

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap justify-between gap-2 text-sm">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 break-words">{children}</dd>
  </div>
);

/** `/admin/users/[id]`: profile, roles, sessions and recent audit, with the staff actions the member's permissions allow. */
export function UserDetail({ userId }: { userId: string }) {
  const query = useAdminUser(userId);
  if (query.isPending) return <Loading label="Loading user" />;
  if (query.error && (isForbidden(query.error) || !query.data)) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  return <Detail userId={userId} detail={query.data as AdminUserDetail} />;
}

function Detail({ userId, detail }: { userId: string; detail: AdminUserDetail }) {
  const { user, profile } = detail;
  const { can } = usePermissions();
  const suspend = useSuspendUser(userId);
  const unsuspend = useUnsuspendUser(userId);
  const revokeSessions = useRevokeSessions(userId);
  const revokeRole = useRevokeRole(userId);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const close = (open: boolean) => !open && setConfirm(null);

  return (
    <AdminPage
      title={profile?.displayName ?? user.email}
      description={profile ? `@${profile.handle}` : "This member has not set up a profile."}
      actions={
        <>
          <Button asChild variant="outline">
            <Link href="/admin/users">All users</Link>
          </Button>
          <PermissionGate permission="user.suspend">
            {user.status === "ACTIVE" && <Button variant="destructive" onClick={() => setConfirm({ kind: "suspend" })}>Suspend</Button>}
            {user.status === "SUSPENDED" && <Button onClick={() => setConfirm({ kind: "unsuspend" })}>Unsuspend</Button>}
          </PermissionGate>
        </>
      }
    >
      {notice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}

      <Section title="Account">
        <dl className="flex flex-col gap-2">
          <Row label="Email">{user.email}</Row>
          <Row label="Status">
            <StatusChip status={user.status} />
          </Row>
          <Row label="Email verified">{formatDateTime(user.emailVerifiedAt)}</Row>
          <Row label="Joined">{formatDateTime(user.createdAt)}</Row>
          {profile?.headline && <Row label="Headline">{profile.headline}</Row>}
          {profile && (
            <Row label="Profile">
              <Link href={`/u/${profile.handle}`} className="text-link underline-offset-4 hover:underline">
                /u/{profile.handle}
              </Link>
            </Row>
          )}
        </dl>
      </Section>

      <Section title="Roles">
        {detail.roles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {detail.roles.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="flex flex-col">
                  <span className="font-medium">{g.roleKey}</span>
                  <span className="text-xs text-muted-foreground">
                    {g.orgId ? `Organization ${g.orgId} · ` : "Platform · "}
                    {g.expiresAt ? `expires ${formatDateTime(g.expiresAt)}` : "no expiry"}
                  </span>
                </span>
                <PermissionGate permission="role.grant">
                  <Button variant="outline" size="sm" aria-label={`Remove role ${g.roleKey}`} onClick={() => setConfirm({ kind: "role", grantId: g.id, roleKey: g.roleKey })}>
                    Remove
                  </Button>
                </PermissionGate>
              </li>
            ))}
          </ul>
        )}
        <PermissionGate permission="role.grant">
          <AddRole userId={userId} onDone={setNotice} />
        </PermissionGate>
      </Section>

      <Section title="Sessions">
        <p className="text-sm">
          {detail.activeSessions} active {detail.activeSessions === 1 ? "session" : "sessions"}.
        </p>
        <PermissionGate permission="user.revoke_sessions">
          <div>
            <Button variant="outline" disabled={detail.activeSessions === 0} onClick={() => setConfirm({ kind: "sessions" })}>
              Sign out everywhere
            </Button>
          </div>
        </PermissionGate>
      </Section>

      {can("audit.view") || detail.recentAudit.length > 0 ? (
        <Section title="Recent activity">
          {detail.recentAudit.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border text-sm">
              {detail.recentAudit.map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium">{a.action}</span>
                  <span className="text-muted-foreground">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}

      {confirm?.kind === "suspend" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title="Suspend this member?"
          description="They are signed out and cannot sign in until you unsuspend them. The reason is recorded."
          confirmLabel="Suspend"
          destructive
          reason={{ label: "Reason", required: true, maxLength: 500 }}
          onConfirm={async (reason) => {
            await suspend.mutateAsync(reason as string);
            setNotice("Member suspended.");
          }}
        />
      )}
      {confirm?.kind === "unsuspend" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title="Unsuspend this member?"
          description="They can sign in again."
          confirmLabel="Unsuspend"
          onConfirm={async () => {
            await unsuspend.mutateAsync();
            setNotice("Member unsuspended.");
          }}
        />
      )}
      {confirm?.kind === "sessions" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title="Sign this member out everywhere?"
          description="Every device is signed out. They can sign in again."
          confirmLabel="Sign out everywhere"
          destructive
          onConfirm={async () => {
            const result = await revokeSessions.mutateAsync();
            setNotice(`Signed out ${result.revoked} ${result.revoked === 1 ? "session" : "sessions"}.`);
          }}
        />
      )}
      {confirm?.kind === "role" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={`Remove ${confirm.roleKey}?`}
          description="They lose what this role grants straight away."
          confirmLabel="Remove role"
          destructive
          onConfirm={async () => {
            await revokeRole.mutateAsync(confirm.grantId);
            setNotice(`Removed ${confirm.roleKey}.`);
          }}
        />
      )}
    </AdminPage>
  );
}

/** A platform role to grant, picked from the role list when the member may read it, typed otherwise. Organization roles need an organization, so they are not offered. */
function AddRole({ userId, onDone }: { userId: string; onDone: (message: string) => void }) {
  const { can } = usePermissions();
  const roles = useRoles(can("rbac.view"));
  const grant = useGrantRole(userId);
  const [roleKey, setRoleKey] = useState("");
  const [expires, setExpires] = useState("");
  const [error, setError] = useState<unknown>(null);
  const platformRoles = (roles.data?.items ?? []).filter((r) => r.scope === "PLATFORM");

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!roleKey || grant.isPending) return;
    setError(null);
    try {
      // The end of the chosen day, India time, which is the clock staff work in.
      const expiresAt = expires ? new Date(`${expires}T23:59:59+05:30`).toISOString() : undefined;
      await grant.mutateAsync({ roleKey, ...(expiresAt ? { expiresAt } : {}) });
      onDone(`Added ${roleKey}.`);
      setRoleKey("");
      setExpires("");
    } catch (err) {
      setError(err);
    }
  }

  return (
    <form onSubmit={add} aria-label="Add a role" className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="grant-role" className="text-sm font-medium">
          Add role
        </label>
        {roles.data ? (
          <select id="grant-role" className={filterControl} value={roleKey} onChange={(e) => setRoleKey(e.target.value)}>
            <option value="">Choose a role</option>
            {platformRoles.map((r) => (
              <option key={r.id} value={r.key}>
                {r.name} ({r.key})
              </option>
            ))}
          </select>
        ) : (
          <Input id="grant-role" value={roleKey} onChange={(e) => setRoleKey(e.target.value.trim())} placeholder="Role key" className="w-48" />
        )}
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="grant-expires" className="text-sm font-medium">
          Expires <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input id="grant-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="w-44" />
      </div>
      <Button type="submit" disabled={!roleKey || grant.isPending}>
        {grant.isPending ? "Adding" : "Add"}
      </Button>
      {error !== null && (
        <p role="alert" className="basis-full text-sm text-error">
          {adminMessage(error)}
        </p>
      )}
    </form>
  );
}
