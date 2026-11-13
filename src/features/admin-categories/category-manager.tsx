"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, adminMessage, type Column } from "@/features/admin-kit";
import { fieldErrors } from "@/lib/api";
import { useCategories, useCreateCategory, useDeleteCategory, useUpdateCategory, type Category } from "./queries";

type Editing = { mode: "create" } | { mode: "edit"; category: Category };

/** Create or rename a category, set its place in the list and whether it shows. An edit sends only what changed. */
function CategoryDialog({ editing, onClose }: { editing: Editing; onClose: () => void }) {
  const category = editing.mode === "edit" ? editing.category : null;
  const create = useCreateCategory();
  const update = useUpdateCategory();
  const [name, setName] = useState(category?.name ?? "");
  const [position, setPosition] = useState(category ? String(category.position) : "");
  const [isActive, setActive] = useState(category?.isActive ?? true);
  const [error, setError] = useState<unknown>(null);
  const busy = create.isPending || update.isPending;
  const fields = fieldErrors(error);

  const positionNumber = position.trim() === "" ? undefined : Number(position);
  const positionOk = positionNumber === undefined || (Number.isInteger(positionNumber) && positionNumber >= 0 && positionNumber <= 10_000);
  const nameOk = name.trim().length >= 2;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !nameOk || !positionOk) return;
    setError(null);
    try {
      if (category) {
        const body = {
          ...(name.trim() !== category.name ? { name: name.trim() } : {}),
          ...(positionNumber !== undefined && positionNumber !== category.position ? { position: positionNumber } : {}),
          ...(isActive !== category.isActive ? { isActive } : {}),
        };
        if (Object.keys(body).length > 0) await update.mutateAsync({ id: category.id, body });
      } else {
        await create.mutateAsync({ name: name.trim(), ...(positionNumber !== undefined ? { position: positionNumber } : {}), isActive });
      }
      onClose();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{category ? `Edit ${category.name}` : "New category"}</DialogTitle>
            <DialogDescription>{category ? `Address: ${category.slug}. It stays the same when you rename.` : "The address is made from the name."}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1">
            <label htmlFor="cat-name" className="text-sm font-medium">
              Name
            </label>
            <Input id="cat-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(fields.name)} />
            {fields.name && <p className="text-sm text-error">{fields.name}</p>}
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="cat-position" className="text-sm font-medium">
              Position <span className="font-normal text-muted-foreground">(lower comes first)</span>
            </label>
            <Input id="cat-position" inputMode="numeric" value={position} onChange={(e) => setPosition(e.target.value)} aria-invalid={!positionOk} />
            {!positionOk && <p className="text-sm text-error">Use a whole number from 0 to 10000.</p>}
            {fields.position && <p className="text-sm text-error">{fields.position}</p>}
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-4" checked={isActive} onChange={(e) => setActive(e.target.checked)} />
            Show it in the catalog and course editor
          </label>
          {error !== null && (
            <p role="alert" className="text-sm text-error">
              {adminMessage(error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !nameOk || !positionOk}>
              {busy ? "Saving" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** `/admin/categories`: every course category, inactive ones included. A category courses use cannot be deleted; the API's answer says so. */
export function CategoryManager() {
  const categories = useCategories();
  const remove = useDeleteCategory();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [doomed, setDoomed] = useState<Category | null>(null);

  const columns: Column<Category>[] = [
    { id: "name", header: "Name", cell: (c) => <span className="font-medium">{c.name}</span> },
    { id: "slug", header: "Address", cell: (c) => c.slug },
    { id: "position", header: "Position", cell: (c) => c.position },
    { id: "state", header: "Shown", cell: (c) => <StatusChip status={c.isActive ? "ACTIVE" : "OFF"} label={c.isActive ? "Shown" : "Hidden"} /> },
    {
      id: "actions",
      header: "Actions",
      cell: (c) => (
        <PermissionGate permission="course.categories.manage">
        <div className="flex gap-2">
          <Button variant="outline" size="sm" aria-label={`Edit ${c.name}`} onClick={() => setEditing({ mode: "edit", category: c })}>
            Edit
          </Button>
          <Button variant="outline" size="sm" aria-label={`Delete ${c.name}`} onClick={() => setDoomed(c)}>
            Delete
          </Button>
        </div>
        </PermissionGate>
      ),
    },
  ];

  return (
    <AdminPage
      title="Categories"
      description="How courses are grouped. Deactivate a category instead of deleting it once courses use it."
      actions={
        <PermissionGate permission="course.categories.manage">
          <Button onClick={() => setEditing({ mode: "create" })}>New category</Button>
        </PermissionGate>
      }
    >
      <DataTable
        label="Categories"
        columns={columns}
        rowKey={(c) => c.id}
        query={categories}
        cursor=""
        onCursor={() => undefined}
        empty={{ title: "No categories", hint: "Create the first one." }}
      />
      {editing && <CategoryDialog key={editing.mode === "edit" ? editing.category.id : "new"} editing={editing} onClose={() => setEditing(null)} />}
      {doomed && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDoomed(null)}
          title={`Delete ${doomed.name}?`}
          description="This cannot be undone. A category that courses use cannot be deleted."
          confirmLabel="Delete category"
          destructive
          onConfirm={() => remove.mutateAsync(doomed.id)}
        />
      )}
    </AdminPage>
  );
}
