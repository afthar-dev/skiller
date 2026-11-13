"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, adminMessage, filterControl, formatDateTime, oneOf, useUrlFilters, type Column } from "@/features/admin-kit";
import { fieldErrors } from "@/lib/api";
import { bpsToPercent, formatPaise } from "@/lib/money/format";
import { FilterBar } from "./filter-bar";
import { useCoupons, useCreateCoupon, useDeleteCoupon, useUpdateCoupon, type Coupon, type CouponInput } from "./queries";

const valueText = (c: Coupon) => (c.kind === "PERCENT" ? `${bpsToPercent(c.value)}% off` : `${formatPaise(c.value)} off`);
const scopeText = (c: Coupon) => (c.scope === "ALL" ? "Everything" : c.scope === "SELLER" ? `Seller ${c.ownerType ?? ""} ${c.ownerId ?? ""}` : `Item ${c.itemType ?? ""} ${c.itemId ?? ""}`);

/** An `<input type=datetime-local>` value (a local time) as the ISO instant the API wants. */
const isoOf = (local: string): string | undefined => {
  if (!local) return undefined;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

function CouponDialog({ onClose }: { onClose: () => void }) {
  const create = useCreateCoupon();
  const [f, setF] = useState({ code: "", kind: "PERCENT" as "PERCENT" | "FLAT", value: "", scope: "ALL" as "ALL" | "SELLER" | "ITEM", ownerType: "USER" as "USER" | "ORG", ownerId: "", itemType: "", itemId: "", maxUses: "", expiresAt: "" });
  const [error, setError] = useState<unknown>(null);
  const fields = fieldErrors(error);
  const set = (patch: Partial<typeof f>) => setF((s) => ({ ...s, ...patch }));
  const valueOk = /^[1-9]\d{0,14}$/.test(f.value.trim());
  const maxOk = f.maxUses.trim() === "" || /^[1-9]\d{0,6}$/.test(f.maxUses.trim());

  async function save(e: FormEvent) {
    e.preventDefault();
    if (create.isPending || !valueOk || !maxOk || f.code.trim().length < 3) return;
    setError(null);
    const body: CouponInput = {
      code: f.code.trim(),
      kind: f.kind,
      value: f.value.trim(),
      scope: f.scope,
      ...(f.scope === "SELLER" ? { ownerType: f.ownerType, ownerId: f.ownerId.trim() } : {}),
      ...(f.scope === "ITEM" ? { itemType: f.itemType.trim(), itemId: f.itemId.trim() } : {}),
      ...(f.maxUses.trim() ? { maxUses: Number(f.maxUses) } : {}),
      ...(isoOf(f.expiresAt) ? { expiresAt: isoOf(f.expiresAt) } : {}),
    };
    try {
      await create.mutateAsync(body);
      onClose();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New platform coupon</DialogTitle>
            <DialogDescription>The platform pays for the discount. The code, kind and value cannot change later.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label htmlFor="c-code" className="text-sm font-medium">
                Code
              </label>
              <Input id="c-code" value={f.code} maxLength={32} onChange={(e) => set({ code: e.target.value })} aria-invalid={Boolean(fields.code)} />
              {fields.code && <p className="text-sm text-error">{fields.code}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="c-kind" className="text-sm font-medium">
                Kind
              </label>
              <select id="c-kind" className={filterControl} value={f.kind} onChange={(e) => set({ kind: e.target.value as "PERCENT" | "FLAT" })}>
                <option value="PERCENT">Percent</option>
                <option value="FLAT">Flat amount</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="c-value" className="text-sm font-medium">
                {f.kind === "PERCENT" ? "Value in basis points" : "Value in paise"}{" "}
                <span className="font-normal text-muted-foreground">({valueOk ? (f.kind === "PERCENT" ? `${bpsToPercent(f.value.trim())}%` : formatPaise(f.value.trim())) : f.kind === "PERCENT" ? "2000 is 20%" : "5000 is ₹50"})</span>
              </label>
              <Input id="c-value" inputMode="numeric" value={f.value} onChange={(e) => set({ value: e.target.value })} aria-invalid={Boolean(fields.value)} />
              {fields.value && <p className="text-sm text-error">{fields.value}</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="c-scope" className="text-sm font-medium">
                Applies to
              </label>
              <select id="c-scope" className={filterControl} value={f.scope} onChange={(e) => set({ scope: e.target.value as typeof f.scope })}>
                <option value="ALL">Everything</option>
                <option value="SELLER">One seller</option>
                <option value="ITEM">One item</option>
              </select>
            </div>
            {f.scope === "SELLER" && (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="c-owner-type" className="text-sm font-medium">
                    Seller type
                  </label>
                  <select id="c-owner-type" className={filterControl} value={f.ownerType} onChange={(e) => set({ ownerType: e.target.value as "USER" | "ORG" })}>
                    <option value="USER">Person</option>
                    <option value="ORG">Organisation</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="c-owner-id" className="text-sm font-medium">
                    Seller id
                  </label>
                  <Input id="c-owner-id" value={f.ownerId} maxLength={100} onChange={(e) => set({ ownerId: e.target.value })} />
                </div>
              </>
            )}
            {f.scope === "ITEM" && (
              <>
                <div className="flex flex-col gap-1">
                  <label htmlFor="c-item-type" className="text-sm font-medium">
                    Item type
                  </label>
                  <Input id="c-item-type" value={f.itemType} maxLength={40} placeholder="COURSE" onChange={(e) => set({ itemType: e.target.value })} />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="c-item-id" className="text-sm font-medium">
                    Item id
                  </label>
                  <Input id="c-item-id" value={f.itemId} maxLength={100} onChange={(e) => set({ itemId: e.target.value })} />
                </div>
              </>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="c-max" className="text-sm font-medium">
                Most uses <span className="font-normal text-muted-foreground">(blank is no limit)</span>
              </label>
              <Input id="c-max" inputMode="numeric" value={f.maxUses} onChange={(e) => set({ maxUses: e.target.value })} aria-invalid={!maxOk} />
              {!maxOk && <p className="text-sm text-error">Use a whole number of 1 or more.</p>}
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="c-expires" className="text-sm font-medium">
                Expires <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Input id="c-expires" type="datetime-local" value={f.expiresAt} onChange={(e) => set({ expiresAt: e.target.value })} />
            </div>
          </div>
          {error !== null && Object.keys(fields).length === 0 && (
            <p role="alert" className="text-sm text-error">
              {adminMessage(error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending || !valueOk || !maxOk || f.code.trim().length < 3}>
              {create.isPending ? "Saving" : "Create coupon"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** `/admin/coupons`: platform-funded coupons. A used coupon is switched off, never deleted; the API says so if you try. */
export function CouponsList() {
  const url = useUrlFilters(["active", "code"] as const);
  const filters = { ...url.values, active: oneOf(url.values.active, ["true", "false"] as const) };
  const query = useCoupons(filters, url.cursor);
  const update = useUpdateCoupon();
  const remove = useDeleteCoupon();
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState<Coupon | null>(null);
  const [doomed, setDoomed] = useState<Coupon | null>(null);

  const columns: Column<Coupon>[] = [
    { id: "code", header: "Code", cell: (c) => <span className="font-medium">{c.code}</span> },
    { id: "value", header: "Discount", cell: (c) => valueText(c) },
    { id: "scope", header: "Applies to", cell: (c) => <span className="break-all">{scopeText(c)}</span> },
    { id: "used", header: "Used", cell: (c) => (c.maxUses === null ? `${c.usedCount}` : `${c.usedCount} of ${c.maxUses}`) },
    { id: "expires", header: "Expires", cell: (c) => (c.expiresAt ? formatDateTime(c.expiresAt) : "Never") },
    { id: "state", header: "State", cell: (c) => <StatusChip status={c.isActive ? "ACTIVE" : "OFF"} label={c.isActive ? "On" : "Off"} /> },
    {
      id: "actions",
      header: "Actions",
      cell: (c) => (
        <PermissionGate permission="billing.coupons.manage">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" aria-label={`${c.isActive ? "Switch off" : "Switch on"} ${c.code}`} onClick={() => setToggling(c)}>
              {c.isActive ? "Switch off" : "Switch on"}
            </Button>
            <Button variant="outline" size="sm" aria-label={`Delete ${c.code}`} onClick={() => setDoomed(c)}>
              Delete
            </Button>
          </div>
        </PermissionGate>
      ),
    },
  ];

  return (
    <AdminPage
      title="Coupons"
      description="Discounts the platform pays for."
      actions={
        <PermissionGate permission="billing.coupons.manage">
          <Button onClick={() => setCreating(true)}>New coupon</Button>
        </PermissionGate>
      }
    >
      <FilterBar
        label="Filter coupons"
        url={url}
        fields={[
          { name: "active", label: "State", kind: "select", options: ["true", "false"], labels: { true: "On", false: "Off" } },
          { name: "code", label: "Code starts with", kind: "text" },
        ]}
      />
      <DataTable label="Coupons" columns={columns} rowKey={(c) => c.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No platform coupons" }} filtered={url.active > 0} onClear={url.clear} />
      {creating && <CouponDialog onClose={() => setCreating(false)} />}
      {toggling && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setToggling(null)}
          title={`${toggling.isActive ? "Switch off" : "Switch on"} ${toggling.code}?`}
          description={toggling.isActive ? "Nobody can use it until it is switched on again." : "It can be used again."}
          confirmLabel={toggling.isActive ? "Switch off" : "Switch on"}
          onConfirm={() => update.mutateAsync({ id: toggling.id, body: { isActive: !toggling.isActive } })}
        />
      )}
      {doomed && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDoomed(null)}
          title={`Delete ${doomed.code}?`}
          description="This cannot be undone. A coupon that has been used cannot be deleted; switch it off instead."
          confirmLabel="Delete coupon"
          destructive
          onConfirm={() => remove.mutateAsync(doomed.id)}
        />
      )}
    </AdminPage>
  );
}
