"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, ConfirmDialog, PermissionGate, StatusChip, adminMessage, formatDateTime, humanize, istToIso } from "@/features/admin-kit";
import { useSession } from "@/features/auth";
import { CampaignForm, changedFields } from "./campaign-form";
import { useCampaign, useCampaignAction, usePreview, useTestSend, useUpdateCampaign, type CampaignAction, type CampaignDetail as Detail, type CampaignFields } from "./queries";

const fieldsOf = (c: Detail): CampaignFields => ({ name: c.name, subject: c.subject, bodyMarkdown: c.bodyMarkdown, segment: c.segment });

function Counts({ title, counts }: { title: string; counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-medium">{title}</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : (
        <ul className="flex flex-col gap-0.5 text-sm">
          {entries.map(([k, v]) => (
            <li key={k}>
              {humanize(k)}: {v}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Inside the frame: no remote loads at all (no images from the sender's hosts, no fonts, no frames), only inline styles and data: images. */
const PREVIEW_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`;

/** The mail as members get it. The API's HTML goes into an iframe with every sandbox permission off: no scripts, no forms, no access to this app. */
function PreviewPanel({ id }: { id: string }) {
  const preview = usePreview(id);
  return (
    <section aria-label="Preview" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Preview</h2>
        <Button variant="outline" onClick={() => preview.mutate()} disabled={preview.isPending}>
          {preview.isPending ? "Rendering" : preview.data ? "Refresh preview" : "Preview"}
        </Button>
      </div>
      {preview.error && (
        <p role="alert" className="text-sm text-error">
          {adminMessage(preview.error)}
        </p>
      )}
      {preview.data && (
        <>
          <p className="text-sm">
            Subject: <span className="font-medium">{preview.data.subject}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            Reaches {preview.data.audience} active members right now.{preview.data.requiresApproval ? " That is more than 10,000, so another admin must approve it before it can be sent." : ""}
          </p>
          <iframe title="Email preview" sandbox="" srcDoc={PREVIEW_CSP + preview.data.html} referrerPolicy="no-referrer" className="h-[32rem] w-full rounded-xl border border-border bg-white" />
        </>
      )}
    </section>
  );
}

function TestSend({ id }: { id: string }) {
  const test = useTestSend(id);
  return (
    <div className="flex flex-col gap-1">
      <Button variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
        {test.isPending ? "Sending" : "Send test to me"}
      </Button>
      {test.data?.sent && (
        <p role="status" className="text-sm text-muted-foreground">
          Test sent to your own address.
        </p>
      )}
      {test.error && (
        <p role="alert" className="text-sm text-error">
          {adminMessage(test.error)}
        </p>
      )}
    </div>
  );
}

type Confirming = { action: CampaignAction } | null;

const COPY: Record<CampaignAction, { title: string; description: string; confirm: string; destructive?: boolean }> = {
  approve: { title: "Approve this campaign?", description: "You are approving this exact subject, message and audience. An edit withdraws your approval.", confirm: "Approve" },
  send: { title: "Send this campaign?", description: "Members receive it once it starts. Leave the time blank to send now.", confirm: "Send" },
  pause: { title: "Pause sending?", description: "It stops after the current batch. You can resume it.", confirm: "Pause" },
  resume: { title: "Resume sending?", description: "It carries on with the members it has not reached.", confirm: "Resume" },
  cancel: { title: "Cancel this campaign?", description: "Members it has not reached are skipped. This cannot be undone.", confirm: "Cancel campaign", destructive: true },
};

/** `/admin/campaigns/[id]`: a campaign's text, audience, stats and state, and the actions its state allows. */
export function CampaignDetail({ campaignId }: { campaignId: string }) {
  const query = useCampaign(campaignId);
  const { me } = useSession();
  const act = useCampaignAction(campaignId);
  const update = useUpdateCampaign(campaignId);
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<Confirming>(null);
  const [scheduledAt, setScheduledAt] = useState("");

  if (query.isPending) return <Loading label="Loading campaign" />;
  if (query.error || !query.data) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const c = query.data;
  const mine = (me?.user as { id?: string } | undefined)?.id;
  const draft = c.status === "DRAFT";
  // The author and the last editor can never approve; the API enforces it and says so if this page is stale.
  const mayApprove = draft && c.approvedById === null && mine !== undefined && mine !== c.createdById && mine !== c.lastEditedById;
  const iso = scheduledAt ? istToIso(scheduledAt) : undefined;

  return (
    <AdminPage title={c.name} description={c.subject}>
      <p>
        <Link href="/admin/campaigns" className="text-sm text-link underline-offset-4 hover:underline">
          All campaigns
        </Link>
      </p>
      <PermissionGate permission="campaign.manage">
        <div className="flex flex-wrap items-start gap-2">
          {draft && (
            <>
              <Button variant="outline" onClick={() => setEditing(true)} disabled={editing}>
                Edit
              </Button>
              <TestSend id={c.id} />
              {mayApprove && <Button onClick={() => setConfirming({ action: "approve" })}>Approve</Button>}
              <Button onClick={() => setConfirming({ action: "send" })}>Send</Button>
            </>
          )}
          {c.status === "SENDING" && <Button variant="outline" onClick={() => setConfirming({ action: "pause" })}>Pause</Button>}
          {c.status === "PAUSED" && <Button variant="outline" onClick={() => setConfirming({ action: "resume" })}>Resume</Button>}
          {["DRAFT", "SCHEDULED", "SENDING", "PAUSED"].includes(c.status) && (
            <Button variant="outline" onClick={() => setConfirming({ action: "cancel" })}>
              Cancel campaign
            </Button>
          )}
        </div>
      </PermissionGate>

      <dl className="flex flex-col gap-2 rounded-xl border border-border p-4 text-sm">
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Status</dt>
          <dd>
            <StatusChip status={c.status} />
          </dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Approval</dt>
          <dd>{c.approvedById ? `Approved by ${c.approvedById} on ${formatDateTime(c.approvedAt)}` : "Not approved"}</dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Written by</dt>
          <dd className="break-all">
            {c.createdById}
            {c.lastEditedById !== c.createdById ? `, last edited by ${c.lastEditedById}` : ""}
          </dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Audience</dt>
          <dd>{c.audienceSize === null ? "Fixed when sending starts" : c.audienceSize}</dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Scheduled</dt>
          <dd>{formatDateTime(c.scheduledAt)}</dd>
        </div>
        <div className="flex gap-4">
          <dt className="w-40 shrink-0 text-muted-foreground">Started / finished</dt>
          <dd>
            {formatDateTime(c.startedAt)} / {formatDateTime(c.finishedAt)}
          </dd>
        </div>
      </dl>

      {editing && draft ? (
        <section aria-label="Edit campaign" className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <h2 className="font-display text-lg font-bold">Edit</h2>
          {c.approvedById && <p className="text-sm text-muted-foreground">This campaign is approved. Saving a change withdraws the approval.</p>}
          <CampaignForm
            initial={fieldsOf(c)}
            submitLabel="Save changes"
            onCancel={() => setEditing(false)}
            onSubmit={async (next) => {
              const patch = changedFields(fieldsOf(c), next);
              if (Object.keys(patch).length > 0) await update.mutateAsync(patch);
              setEditing(false);
            }}
          />
        </section>
      ) : (
        <section aria-label="Message" className="flex flex-col gap-2">
          <h2 className="font-display text-lg font-bold">Message</h2>
          <pre className="max-h-80 overflow-auto rounded-md bg-muted p-3 text-sm break-words whitespace-pre-wrap">{c.bodyMarkdown}</pre>
          <p className="text-xs break-all text-muted-foreground">Audience rules: {JSON.stringify(c.segment)}</p>
        </section>
      )}

      <PermissionGate permission="campaign.manage">
        <PreviewPanel key={c.updatedAt} id={c.id} />
      </PermissionGate>

      <section aria-label="Results" className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-bold">Results</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <Counts title="Mail" counts={c.stats} />
          <Counts title="Recipients" counts={c.recipients} />
          <Counts title="Skipped" counts={c.skipped} />
        </div>
      </section>

      {confirming && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirming(null)}
          title={COPY[confirming.action].title}
          description={
            confirming.action === "send" ? (
              <div className="flex flex-col gap-3">
                <p>{COPY.send.description}</p>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Send at <span className="font-normal text-muted-foreground">(IST, optional)</span>
                  <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className="w-60" />
                </label>
              </div>
            ) : (
              COPY[confirming.action].description
            )
          }
          confirmLabel={COPY[confirming.action].confirm}
          destructive={COPY[confirming.action].destructive}
          onConfirm={() => act.mutateAsync({ action: confirming.action, scheduledAt: confirming.action === "send" ? iso : undefined })}
        />
      )}
    </AdminPage>
  );
}
