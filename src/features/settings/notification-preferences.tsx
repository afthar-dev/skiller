"use client";

import { useState } from "react";
import { ErrorState, Empty, Loading, NoAccess } from "@/components/page-states";
import { Switch } from "@/components/ui/switch";
import { ApiError, friendlyMessage } from "@/lib/api";
import { usePreferences, useSetPreference, type Preference, type PreferenceType } from "./queries";

const LABELS: Partial<Record<PreferenceType, string>> = {
  welcome: "Welcome",
  "media.ready": "Upload ready",
  "media.failed": "Upload failed",
  "role.granted": "New role",
  "subscription.activated": "Subscription started",
  "subscription.payment_failed": "Subscription payment failed",
  "subscription.expired": "Subscription ended",
  "order.receipt": "Order receipt",
  "order.sale": "You made a sale",
  "order.fulfilment_failed": "Order problem",
  "earnings.available": "Earnings available",
  "refund.processed": "Refund processed",
  "refund.rejected": "Refund declined",
  "payout.requested": "Payout requested",
  "payout.approved": "Payout approved",
  "payout.rejected": "Payout declined",
  "payout.paid": "Payout paid",
  "payout.failed": "Payout failed",
  "payout_account.changed": "Payout account changed",
  "course.approved": "Course approved",
  "course.rejected": "Course not approved",
  "course.review": "New course review",
  "course.review_reply": "Reply to your review",
  "course.question": "New course question",
  "course.answer": "Answer to your question",
  "certificate.issued": "Certificate issued",
  "certificate.name_needed": "Certificate needs your name",
  "reel.published": "Reel published",
  "reel.failed": "Reel failed",
  "reel.like": "Reel likes",
  "reel.comment": "Reel comments",
  "reel.reply": "Replies to your comments",
  "message.new": "New message",
  "moderation.hidden": "Content hidden",
  "moderation.removed": "Content removed",
  "moderation.restored": "Content restored",
  "moderation.strike": "Moderation strike",
  "moderation.restricted": "Account restriction",
  promo: "Offers and announcements",
  marketing_opt_in: "Promotional email",
};

export const labelFor = (type: PreferenceType): string => {
  const known = LABELS[type];
  if (known) return known;
  const words = type.replace(/[._]/g, " ");
  return words[0].toUpperCase() + words.slice(1);
};

// Promotional email consent is a single email-only choice.
const EMAIL_ONLY: PreferenceType[] = ["marketing_opt_in"];

function Row({ pref, onChange }: { pref: Preference; onChange: (change: { inApp?: boolean; email?: boolean }) => void }) {
  const label = labelFor(pref.type);
  const emailOnly = EMAIL_ONLY.includes(pref.type);
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <span className="min-w-0 flex-1 basis-40 font-medium">{label}</span>
      <div className="flex items-center gap-5 text-sm">
        {!emailOnly && (
          <label className="flex items-center gap-2">
            <Switch checked={pref.inApp} onCheckedChange={(inApp) => onChange({ inApp })} aria-label={`${label} in-app`} />
            <span aria-hidden>In-app</span>
          </label>
        )}
        <label className="flex items-center gap-2">
          <Switch checked={pref.email} onCheckedChange={(email) => onChange({ email })} aria-label={emailOnly ? label : `${label} email`} />
          <span aria-hidden>Email</span>
        </label>
      </div>
    </li>
  );
}

/** Per-type in-app and email switches. Each switch saves on its own. */
export function NotificationPreferences() {
  const prefs = usePreferences();
  const save = useSetPreference();
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (prefs.isPending) return <Loading label="Loading your preferences" />;
  if (prefs.isError) {
    if (prefs.error instanceof ApiError && prefs.error.status === 403) return <NoAccess />;
    return <ErrorState error={prefs.error} onRetry={() => void prefs.refetch()} />;
  }
  if (prefs.data.items.length === 0) return <Empty title="No notification settings" />;

  function change(type: PreferenceType, patch: { inApp?: boolean; email?: boolean }) {
    setMessage(null);
    setSaved(false);
    save.mutate({ type, ...patch }, { onSuccess: () => setSaved(true), onError: (e) => setMessage(friendlyMessage(e)) });
  }

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p role="alert" className="text-sm text-error">
          {message}
        </p>
      )}
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {saved && !message ? "Saved" : ""}
      </p>
      <ul className="divide-y divide-border">
        {prefs.data.items.map((pref) => (
          <Row key={pref.type} pref={pref} onChange={(patch) => change(pref.type, patch)} />
        ))}
      </ul>
    </div>
  );
}
