"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ConfirmButton, Select, usePlan, useStudioCourses } from "@/features/studio-courses";
import { actionError, buildCoupon, discountText, refusalOf, type FormValues, type Problems } from "./helpers";
import { useCoupons, useCreateCoupon, useDeleteCoupon, useSwitchCoupon } from "./queries";
import type { Coupon } from "./types";

const link = "rounded-sm text-link underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";
const EMPTY: FormValues = { code: "", kind: "PERCENT", value: "", scope: "SELLER", courseId: "", maxUses: "", lastDay: "" };

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Kolkata" });

function PlanPrompt() {
  return (
    <div role="note" className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
      <p className="font-medium">Your plan does not include coupons.</p>
      <p className="mt-1">
        Coupons come out of your share of a sale and are part of the paid plans.{" "}
        <Link href="/settings/plan" className={link}>
          See plans
        </Link>
      </p>
    </div>
  );
}

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}

function CreateForm({ allowed }: { allowed: boolean }) {
  const base = useId();
  const create = useCreateCoupon();
  const courses = useStudioCourses();
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [problems, setProblems] = useState<Problems>({});
  const [message, setMessage] = useState<string | null>(null);
  const [needsUpgrade, setNeedsUpgrade] = useState(false);
  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const ids = { code: `${base}-code`, kind: `${base}-kind`, value: `${base}-value`, scope: `${base}-scope`, course: `${base}-course`, maxUses: `${base}-max`, lastDay: `${base}-day` };
  const bad = (name: keyof Problems) => (problems[name] ? true : undefined);
  const describe = (name: keyof Problems, id: string) => (problems[name] ? `${id}-error` : undefined);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    setNeedsUpgrade(false);
    const built = buildCoupon(values);
    if (built.problems) return setProblems(built.problems);
    setProblems({});
    try {
      await create.mutateAsync(built.body);
      setValues(EMPTY);
    } catch (e) {
      const refusal = refusalOf(e);
      setProblems(refusal.fields);
      setMessage(refusal.message ?? null);
      setNeedsUpgrade(Boolean(refusal.needsUpgrade));
    }
  }

  const items = courses.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-xl flex-col gap-4 rounded-xl border border-border bg-card p-4" aria-label="New coupon">
      <h2 className="font-display text-xl font-bold">New coupon</h2>
      {needsUpgrade && <PlanPrompt />}
      <Field id={ids.code} label="Code" error={problems.code} hint="3 to 32 characters. Learners type it at checkout.">
        <Input id={ids.code} value={values.code} autoComplete="off" autoCapitalize="characters" aria-invalid={bad("code")} aria-describedby={describe("code", ids.code)} className="h-11 text-base md:h-9" disabled={!allowed} onChange={(e) => set("code", e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={ids.kind} label="Type">
          <Select id={ids.kind} value={values.kind} disabled={!allowed} onChange={(e) => set("kind", e.target.value as FormValues["kind"])}>
            <option value="PERCENT">Percent off</option>
            <option value="FLAT">Amount off</option>
          </Select>
        </Field>
        <Field id={ids.value} label={values.kind === "PERCENT" ? "Percent off" : "Amount off (rupees)"} error={problems.value}>
          <Input id={ids.value} inputMode="decimal" value={values.value} aria-invalid={bad("value")} aria-describedby={describe("value", ids.value)} className="h-11 text-base md:h-9" disabled={!allowed} onChange={(e) => set("value", e.target.value)} />
        </Field>
      </div>
      <Field id={ids.scope} label="Applies to">
        <Select id={ids.scope} value={values.scope} disabled={!allowed} onChange={(e) => set("scope", e.target.value as FormValues["scope"])}>
          <option value="SELLER">All my courses</option>
          <option value="ITEM">One course</option>
        </Select>
      </Field>
      {values.scope === "ITEM" && (
        <Field id={ids.course} label="Course" error={problems.course}>
          <Select id={ids.course} value={values.courseId} aria-invalid={bad("course")} aria-describedby={describe("course", ids.course)} disabled={!allowed || courses.isPending} onChange={(e) => set("courseId", e.target.value)}>
            <option value="">Choose a course</option>
            {items.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={ids.maxUses} label="Maximum uses (optional)" error={problems.maxUses}>
          <Input id={ids.maxUses} inputMode="numeric" value={values.maxUses} aria-invalid={bad("maxUses")} aria-describedby={describe("maxUses", ids.maxUses)} className="h-11 text-base md:h-9" disabled={!allowed} onChange={(e) => set("maxUses", e.target.value)} />
        </Field>
        <Field id={ids.lastDay} label="Last day (optional)" error={problems.lastDay}>
          <Input id={ids.lastDay} type="date" value={values.lastDay} aria-invalid={bad("lastDay")} aria-describedby={describe("lastDay", ids.lastDay)} className="h-11 text-base md:h-9" disabled={!allowed} onChange={(e) => set("lastDay", e.target.value)} />
        </Field>
      </div>
      {message && (
        <p role="alert" className="text-sm text-error">
          {message}
        </p>
      )}
      <div>
        <Button type="submit" disabled={!allowed || create.isPending}>
          {create.isPending ? "Creating" : "Create coupon"}
        </Button>
      </div>
    </form>
  );
}

function CouponRow({ coupon }: { coupon: Coupon }) {
  const toggle = useSwitchCoupon();
  const remove = useDeleteCoupon();
  const error = toggle.isError ? toggle.error : remove.isError ? remove.error : null;
  const unused = coupon.usedCount === 0;

  return (
    <li className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-lg font-semibold break-all">{coupon.code}</p>
          <p className="text-sm">{discountText(coupon)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {coupon.scope === "ITEM" ? "One course" : "All your courses"}
            {" · "}
            {coupon.maxUses === null ? `${coupon.usedCount} used` : `${coupon.usedCount} of ${coupon.maxUses} used`}
            {coupon.expiresAt && ` · ends ${dateOf(coupon.expiresAt)}`}
          </p>
          {!unused && <p className="mt-1 text-sm text-muted-foreground">It has been used, so it cannot be deleted. Switch it off to stop it.</p>}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-medium">{coupon.isActive ? "On" : "Off"}</span>
          <Switch
            checked={coupon.isActive}
            disabled={toggle.isPending}
            aria-label={`${coupon.code} is ${coupon.isActive ? "on" : "off"}`}
            onCheckedChange={(isActive) => toggle.mutate({ id: coupon.id, isActive })}
          />
          {unused && (
            <ConfirmButton label="Delete" name={coupon.code} question={`Delete ${coupon.code}? This cannot be undone.`} pending={remove.isPending} onConfirm={() => remove.mutate(coupon.id)} />
          )}
        </div>
      </div>
      {error !== null && (
        <p role="alert" className="mt-2 text-sm text-error">
          {actionError(error)}
        </p>
      )}
    </li>
  );
}

/** Studio coupons: the list with switch and delete, and the form to make one. */
export function CouponManager() {
  const coupons = useCoupons();
  const plan = usePlan();
  const items = coupons.data?.pages.flatMap((p) => p.items) ?? [];
  const allowed = (plan.data?.limits as { creator_coupons?: unknown } | undefined)?.creator_coupons !== false;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Coupons</h1>
        <p className="text-sm text-muted-foreground">Discounts come out of your share of the sale.</p>
      </div>
      {!allowed && <PlanPrompt />}
      <CreateForm allowed={allowed} />
      {coupons.isPending ? (
        <Loading label="Loading your coupons" />
      ) : coupons.isError ? (
        <ErrorState error={coupons.error} onRetry={() => void coupons.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No coupons yet" hint="Make one above and share the code with learners." />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((c) => (
              <CouponRow key={c.id} coupon={c} />
            ))}
          </ul>
          {coupons.hasNextPage && (
            <Button type="button" variant="outline" className="self-center" disabled={coupons.isFetchingNextPage} onClick={() => void coupons.fetchNextPage()}>
              {coupons.isFetchingNextPage ? "Loading" : "Load more"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
