"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AdminPage, DataTable, FilterBar, PermissionGate, StatusChip, formatDateTime, oneOf, useUrlFilters, type Column } from "@/features/admin-kit";
import { CampaignForm } from "./campaign-form";
import { CAMPAIGN_STATUSES, useCampaigns, useCreateCampaign, type Campaign } from "./queries";

const COLUMNS: Column<Campaign>[] = [
  {
    id: "name",
    header: "Campaign",
    cell: (c) => (
      <div className="flex min-w-0 flex-col">
        <Link href={`/admin/campaigns/${c.id}`} className="font-medium text-link underline-offset-4 hover:underline">
          {c.name}
        </Link>
        <span className="truncate text-xs text-muted-foreground">{c.subject}</span>
      </div>
    ),
  },
  { id: "status", header: "Status", cell: (c) => <StatusChip status={c.status} /> },
  { id: "audience", header: "Audience", cell: (c) => (c.audienceSize === null ? "Not fixed yet" : c.audienceSize) },
  { id: "when", header: "Scheduled", cell: (c) => formatDateTime(c.scheduledAt) },
  { id: "created", header: "Created", cell: (c) => formatDateTime(c.createdAt) },
];

/** `/admin/campaigns`: promotional email campaigns, newest first, with a status filter in the url and a form for a new draft. */
export function CampaignsList() {
  const url = useUrlFilters(["status"] as const);
  const status = oneOf(url.values.status, CAMPAIGN_STATUSES);
  const query = useCampaigns(status, url.cursor);
  const create = useCreateCampaign();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  return (
    <AdminPage
      title="Campaigns"
      description="Promotional emails. A large send needs a second admin to approve it."
      actions={
        <PermissionGate permission="campaign.manage">
          <Button onClick={() => setCreating(true)}>New campaign</Button>
        </PermissionGate>
      }
    >
      <FilterBar label="Filter campaigns" url={url} fields={[{ name: "status", label: "Status", kind: "select", options: CAMPAIGN_STATUSES }]} />
      <DataTable label="Campaigns" columns={COLUMNS} rowKey={(c) => c.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No campaigns yet", hint: "Write the first one." }} filtered={url.active > 0} onClear={url.clear} />
      {creating && (
        <Dialog open onOpenChange={(open) => !open && setCreating(false)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>New campaign</DialogTitle>
              <DialogDescription>It starts as a draft. Nothing is sent until you send it.</DialogDescription>
            </DialogHeader>
            <CampaignForm
              submitLabel="Create draft"
              onCancel={() => setCreating(false)}
              onSubmit={async (fields) => {
                const made = await create.mutateAsync(fields);
                setCreating(false);
                router.push(`/admin/campaigns/${made.id}`);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </AdminPage>
  );
}
