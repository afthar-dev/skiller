"use client";

import { notFound, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, adminMessage, filterControl, usePermissions } from "@/features/admin-kit";
import { fieldErrors } from "@/lib/api";
import { useCreateRole, usePermissionCatalog, useRoles, useUpdateRole, type Permission, type Role } from "./queries";

const KEY_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;
const SUPER_ADMIN = "super_admin";

const sameSet = (a: Iterable<string>, b: Iterable<string>) => {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...x].every((k) => y.has(k));
};

function groupByModule(items: Permission[]): [string, Permission[]][] {
  const groups = new Map<string, Permission[]>();
  for (const p of items) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** `/admin/roles/new`. */
export function NewRolePage() {
  return <RoleEditorLoader roleId={null} />;
}

/** `/admin/roles/[id]`: finds the role in the list (the API has no single-role read). */
export function EditRolePage({ roleId }: { roleId: string }) {
  return <RoleEditorLoader roleId={roleId} />;
}

function RoleEditorLoader({ roleId }: { roleId: string | null }) {
  const roles = useRoles();
  const catalog = usePermissionCatalog();
  if (roles.isPending || catalog.isPending) return <Loading label="Loading role" />;
  if (roles.error) return <AdminError error={roles.error} onRetry={() => void roles.refetch()} />;
  if (catalog.error) return <AdminError error={catalog.error} onRetry={() => void catalog.refetch()} />;
  const role = roleId ? roles.data.items.find((r) => r.id === roleId) : undefined;
  if (roleId && !role) notFound();
  return <RoleEditor role={role} permissions={catalog.data.items} />;
}

/**
 * Create or edit a role. An edit sends only what changed: the name if it changed, and the full permission set only if the set changed (the
 * API replaces the set, so a partial list would remove the rest). The super_admin role's permissions are fixed by the API.
 */
export function RoleEditor({ role, permissions }: { role?: Role; permissions: Permission[] }) {
  const router = useRouter();
  const { can } = usePermissions();
  const create = useCreateRole();
  const update = useUpdateRole(role?.id ?? "");
  const [key, setKey] = useState("");
  const [name, setName] = useState(role?.name ?? "");
  const [scope, setScope] = useState<Role["scope"]>(role?.scope ?? "PLATFORM");
  const [selected, setSelected] = useState<Set<string>>(new Set(role?.permissionKeys ?? []));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  const readOnly = !can("rbac.manage");
  const lockedPermissions = readOnly || role?.key === SUPER_ADMIN;
  const nameChanged = role ? name.trim() !== role.name : true;
  const permissionsChanged = role ? !sameSet(selected, role.permissionKeys) : true;
  const keyOk = role ? true : KEY_PATTERN.test(key);
  const dirty = role ? nameChanged || permissionsChanged : true;
  const canSave = !readOnly && dirty && name.trim() !== "" && keyOk && !create.isPending && !update.isPending;
  const fields = fieldErrors(error);

  function toggle(permissionKey: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(permissionKey);
      else next.delete(permissionKey);
      return next;
    });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    setError(null);
    setMessage(null);
    try {
      if (role) {
        await update.mutateAsync({
          ...(nameChanged ? { name: name.trim() } : {}),
          ...(permissionsChanged && role.key !== SUPER_ADMIN ? { permissionKeys: [...selected] } : {}),
        });
        setMessage("Saved.");
      } else {
        await create.mutateAsync({ key, name: name.trim(), scope, permissionKeys: [...selected] });
        router.push("/admin/roles");
      }
    } catch (err) {
      setError(err);
    }
  }

  return (
    <AdminPage title={role ? role.name : "New role"} description={role ? `Key: ${role.key}${role.isSystem ? " (system role)" : ""}` : "Pick a key, a name and the permissions it grants."}>
      <form onSubmit={save} className="flex max-w-3xl flex-col gap-6">
        {!role && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="role-key" className="text-sm font-medium">
                Key
              </label>
              <Input id="role-key" value={key} onChange={(e) => setKey(e.target.value)} aria-invalid={key !== "" && !keyOk} aria-describedby="role-key-hint" />
              <p id="role-key-hint" className={key !== "" && !keyOk ? "text-sm text-error" : "text-sm text-muted-foreground"}>
                Lower-case letters, digits and underscores, starting with a letter. It cannot be changed later.
              </p>
              {fields.key && <p className="text-sm text-error">{fields.key}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="role-scope" className="text-sm font-medium">
                Scope
              </label>
              <select id="role-scope" className={filterControl} value={scope} onChange={(e) => setScope(e.target.value as Role["scope"])}>
                <option value="PLATFORM">Platform</option>
                <option value="ORG">Organization</option>
              </select>
            </div>
          </>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="role-name" className="text-sm font-medium">
            Name
          </label>
          <Input id="role-name" value={name} maxLength={100} disabled={readOnly} onChange={(e) => setName(e.target.value)} />
          {fields.name && <p className="text-sm text-error">{fields.name}</p>}
        </div>

        <fieldset className="flex flex-col gap-4" disabled={lockedPermissions}>
          <legend className="text-sm font-medium">Permissions ({selected.size})</legend>
          {role?.key === SUPER_ADMIN && <p className="text-sm text-muted-foreground">The super_admin role always holds every permission.</p>}
          {groupByModule(permissions).map(([module, items]) => (
            <div key={module} className="flex flex-col gap-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{module}</p>
              {items.map((p) => (
                <label key={p.key} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/60">
                  <input type="checkbox" className="mt-0.5 size-4" checked={selected.has(p.key)} onChange={(e) => toggle(p.key, e.target.checked)} />
                  <span className="flex flex-col">
                    <span className="font-medium">{p.key}</span>
                    <span className="text-muted-foreground">
                      {p.description}
                      {p.orphan && " (no longer declared in the platform)"}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          ))}
        </fieldset>

        {error !== null && (
          <p role="alert" className="text-sm text-error">
            {adminMessage(error)}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
        {!readOnly && (
          <div>
            <Button type="submit" disabled={!canSave}>
              {create.isPending || update.isPending ? "Saving" : role ? "Save changes" : "Create role"}
            </Button>
          </div>
        )}
      </form>
    </AdminPage>
  );
}
