"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading, NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePlan } from "@/features/studio-courses";
import { ApiError } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { cn } from "@/lib/utils";
import { dateLong, featureLines, findVersion, isStepDown, planErrorText, USAGE_LABELS, usagePercent, usageText, versionFor } from "./helpers";
import { useCancelPlan, usePlans } from "./queries";
import type { MySubscription, Plan, PlanVersion } from "./types";
import { usePlanChange } from "./use-plan-change";

export function PlanPage() {
  const mine = usePlan();
  const plans = usePlans();

  if (mine.isPending || plans.isPending) return <Loading label="Loading your plan" />;
  if (mine.isError) {
    if (mine.error instanceof ApiError && mine.error.code === "CREATOR_REQUIRED") {
      return (
        <NoAccess
          title="Plans are for creators"
          hint="Become a creator to build and sell courses, then pick a plan here."
          action={
            <Button asChild>
              <Link href="/settings/creator">Become a creator</Link>
            </Button>
          }
        />
      );
    }
    return <ErrorState error={mine.error} onRetry={() => void mine.refetch()} />;
  }
  if (plans.isError) return <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />;
  return <PlanView mine={mine.data} plans={plans.data.items.filter((p) => p.audience === "CREATOR" && p.isActive)} />;
}

function Usage({ mine }: { mine: MySubscription }) {
  const rows = USAGE_LABELS.flatMap(([key, label]) => (mine.usage[key] ? [{ key, label, usage: mine.usage[key] }] : []));
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Usage" className="flex flex-col gap-3">
      {rows.map(({ key, label, usage }) => {
        const percent = usagePercent(usage);
        return (
          <li key={key} className="flex flex-col gap-1">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span>{label}</span>
              <span className="text-muted-foreground">{usageText(usage)}</span>
            </div>
            {percent !== null && (
              <div role="progressbar" aria-label={`${label} used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-2 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full rounded-full", percent >= 100 ? "bg-error" : "bg-primary")} style={{ width: `${percent}%` }} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CancelPlan({ mine }: { mine: MySubscription }) {
  const cancel = useCancelPlan();
  const [open, setOpen] = useState(false);
  const until = mine.currentPeriodEnd ? dateLong(mine.currentPeriodEnd) : null;
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Cancel plan
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel your plan?</DialogTitle>
            <DialogDescription>
              {until ? `You keep everything in your plan until ${until}. After that you move to the Free plan, and anything above its limits stops working.` : "You keep your plan until the end of the period you paid for, then move to the Free plan."}
            </DialogDescription>
          </DialogHeader>
          {cancel.isError && (
            <p role="alert" className="text-sm text-error">
              {planErrorText(cancel.error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Keep my plan
            </Button>
            <Button type="button" variant="destructive" disabled={cancel.isPending || !mine.subscriptionId} onClick={() => mine.subscriptionId && cancel.mutate(mine.subscriptionId, { onSuccess: () => setOpen(false) })}>
              {cancel.isPending ? "Cancelling" : "Cancel at the end of the period"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PlanView({ mine, plans }: { mine: MySubscription; plans: Plan[] }) {
  const change = usePlanChange(mine);
  const here = findVersion(plans, mine.plan.versionId);
  const [interval, setInterval] = useState<"MONTH" | "YEAR">(here?.version.interval ?? "MONTH");
  const planName = plans.find((p) => p.key === mine.plan.key)?.name ?? mine.plan.key;
  const scheduled = mine.scheduledPlanVersionId ? findVersion(plans, mine.scheduledPlanVersionId) : null;
  const pastDue = mine.status === "PAST_DUE";
  const paid = Boolean(here && BigInt(here.version.pricePaise) > BigInt(0));
  const endsAt = mine.currentPeriodEnd ? dateLong(mine.currentPeriodEnd) : null;
  const scheduledOn = change.effectiveAt ?? mine.currentPeriodEnd;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-bold">Plan</h1>

      <section aria-label="Your plan" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Your plan</p>
            <p className="font-display text-2xl font-bold">{planName}</p>
            {endsAt && !mine.cancelAtPeriodEnd && paid && <p className="text-sm text-muted-foreground">Renews on {endsAt}</p>}
          </div>
          {paid && !mine.cancelAtPeriodEnd && !scheduled && mine.status !== "CANCELLED" && <CancelPlan mine={mine} />}
        </div>
        {mine.cancelAtPeriodEnd && (
          <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
            {endsAt ? `Your plan ends on ${endsAt}, then you move to the Free plan.` : "Your plan ends at the end of the period, then you move to the Free plan."}
          </p>
        )}
        {pastDue && (
          <p role="note" className="rounded-md border border-error/40 p-3 text-sm">
            Your last payment did not go through.{mine.graceEndsAt ? ` Your plan stays active until ${dateLong(mine.graceEndsAt)}.` : ""} Plan changes are on hold until it is paid.
          </p>
        )}
        {!mine.cancelAtPeriodEnd && (change.state === "scheduled" || scheduled) && (
          <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
            Your plan changes to {change.state === "scheduled" && change.target ? change.target.name : (scheduled?.plan.name ?? "another plan")}
            {scheduledOn ? ` on ${dateLong(scheduledOn)}` : " at the end of the period"}. Until then you keep what you have.
          </p>
        )}
        <Usage mine={mine} />
      </section>

      {change.state === "activating" && (
        <p role="status" className="text-sm">
          Payment received. Activating your plan...
        </p>
      )}
      {change.state === "active" && change.target && (
        <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
          You are now on {change.target.name}.
        </p>
      )}
      {change.state === "confirming" && (
        <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
          We have your payment and are still switching your plan. It updates within a few minutes; this page will show it.
        </p>
      )}
      {change.closed && (
        <p role="status" className="rounded-md border border-border bg-muted/40 p-3 text-sm">
          If you completed the payment, your plan updates within a few minutes.
        </p>
      )}
      {change.error !== null && (
        <p role="alert" className="text-sm text-error">
          {planErrorText(change.error)}
        </p>
      )}

      <section aria-labelledby="plans-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="plans-heading" className="font-display text-xl font-bold">
            Plans
          </h2>
          <div role="group" aria-label="Billing period" className="flex gap-1">
            {(["MONTH", "YEAR"] as const).map((i) => (
              <Button key={i} type="button" size="sm" variant={interval === i ? "default" : "outline"} aria-pressed={interval === i} onClick={() => setInterval(i)}>
                {i === "MONTH" ? "Monthly" : "Yearly"}
              </Button>
            ))}
          </div>
        </div>
        <p className="text-sm text-muted-foreground">An upgrade starts as soon as you pay. A move to a cheaper plan starts when your current period ends.</p>
        {plans.length === 0 ? (
          <Empty title="No plans to show" />
        ) : (
          <ul className="grid gap-3 md:grid-cols-3">
            {plans.map((plan) => {
              const version = versionFor(plan, interval);
              if (!version) return null;
              return (
                <li key={plan.id}>
                  <PlanCard
                    plan={plan}
                    version={version}
                    isCurrent={version.id === mine.plan.versionId}
                    isScheduled={scheduled?.version.id === version.id || (change.state === "scheduled" && change.target?.versionId === version.id)}
                    stepDown={isStepDown(version, here?.version)}
                    samePlan={plan.key === mine.plan.key}
                    hasPlan={Boolean(mine.subscriptionId) && paid}
                    disabled={change.busy || pastDue || Boolean(mine.cancelAtPeriodEnd)}
                    onChoose={() => void change.start({ versionId: version.id, name: plan.name })}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function PlanCard({
  plan,
  version,
  isCurrent,
  isScheduled,
  stepDown,
  samePlan,
  hasPlan,
  disabled,
  onChoose,
}: {
  plan: Plan;
  version: PlanVersion;
  isCurrent: boolean;
  isScheduled: boolean;
  stepDown: boolean;
  /** The same plan in the other billing period: the API books that for the end of the period, with no payment now. */
  samePlan: boolean;
  hasPlan: boolean;
  disabled: boolean;
  onChoose(): void;
}) {
  return (
    <div role="group" aria-label={plan.name} className={cn("flex h-full flex-col gap-3 rounded-xl border bg-card p-4", isCurrent ? "border-primary" : "border-border")}>
      <h3 className="font-display text-lg font-bold">{plan.name}</h3>
      <div>
        <p className="font-display text-2xl font-bold">{formatPaise(version.pricePaise)}</p>
        <p className="text-sm text-muted-foreground">{version.interval === "MONTH" ? "per month" : "per year"}</p>
      </div>
      <ul className="flex flex-1 flex-col gap-1 text-sm">
        {featureLines(version).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {isCurrent ? (
        <p className="text-sm font-medium">Your plan</p>
      ) : isScheduled ? (
        <p className="text-sm font-medium">Scheduled</p>
      ) : (
        <Button type="button" variant={stepDown ? "outline" : "default"} disabled={disabled} onClick={onChoose}>
          {stepDown && hasPlan ? (samePlan ? `Switch to ${version.interval === "YEAR" ? "yearly" : "monthly"} at the end of this period` : `Switch to ${plan.name}`) : `Choose ${plan.name}`}
        </Button>
      )}
    </div>
  );
}
