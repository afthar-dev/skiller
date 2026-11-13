"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, usePermissions, type Column } from "@/features/admin-kit";
import { useDeleteRole, useRoles, type Role } from "./queries";

/** All roles with what they grant. Create, edit and delete show only to members who may manage roles. */
export function RoleList() {
  const roles = useRoles();
  const remove = useDeleteRole();
  const { can } = usePermissions();
  const [doomed, setDoomed] = useState<Role | null>(null);

  const columns: Column<Role>[] = [
    {
      id: "name",
      header: "Role",
      cell: (r) => (
        <div className="flex flex-col">
          <span className="font-medium">{r.name}</span>
          <span className="text-xs text-muted-foreground">{r.key}</span>
        </div>
      ),
    },
    { id: "scope", header: "Scope", cell: (r) => (r.scope === "PLATFORM" ? "Platform" : "Organization") },
    { id: "kind", header: "Kind", cell: (r) => (r.isSystem ? <StatusChip status="system" tone="info" /> : "Custom") },
    { id: "permissions", header: "Permissions", cell: (r) => `${r.permissionKeys.length}` },
    {
      id: "actions",
      header: "Actions",
      cell: (r) => (
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/admin/roles/${r.id}`} aria-label={`${can("rbac.manage") ? "Edit" : "View"} ${r.name}`}>
              {can("rbac.manage") ? "Edit" : "View"}
            </Link>
          </Button>
          <PermissionGate permission="rbac.manage">
            {!r.isSystem && (
              <Button variant="outline" size="sm" onClick={() => setDoomed(r)} aria-label={`Delete ${r.name}`}>
                Delete
              </Button>
            )}
          </PermissionGate>
        </div>
      ),
    },
  ];

  return (
    <AdminPage
      title="Roles"
      description="A role is a named set of permissions. Changes reach everyone who holds the role."
      actions={
        <PermissionGate permission="rbac.manage">
          <Button asChild>
            <Link href="/admin/roles/new">New role</Link>
          </Button>
        </PermissionGate>
      }
    >
      <DataTable
        label="Roles"
        columns={columns}
        rowKey={(r) => r.id}
        query={roles}
        cursor=""
        onCursor={() => undefined}
        empty={{ title: "No roles", hint: "Roles appear here once they exist." }}
      />
      {doomed && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDoomed(null)}
          title={`Delete ${doomed.name}?`}
          description="Everyone who holds this role loses what it grants. This cannot be undone."
          confirmLabel="Delete role"
          destructive
          onConfirm={() => remove.mutateAsync(doomed.id)}
        />
      )}
    </AdminPage>
  );
}
