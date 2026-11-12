"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/features/studio-courses";
import { api, unwrap } from "@/lib/api";
import { buildAccount, dateTimeOf, inCooldown, payoutErrorText, type AccountForm, type AccountProblems } from "./helpers";
import { walletKeys } from "./queries";
import type { CurrentAccount, PayoutAccount } from "./types";

const EMPTY: AccountForm = { type: "BANK", ifsc: "", accountNumber: "", holderName: "", vpa: "", pan: "" };

const STATUS: Record<PayoutAccount["status"], string> = { PENDING: "Pending", VERIFIED: "Verified", FAILED: "Failed", INACTIVE: "Inactive" };

/** The account as the API returned it: masked. Nothing here is built from what was typed. */
function Current({ account }: { account: PayoutAccount }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{account.holderName}</span>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">{STATUS[account.status]}</span>
      </p>
      {account.type === "BANK" ? (
        <p>
          Bank account ending {account.accountLast4 ?? "----"}, IFSC {account.ifsc}
        </p>
      ) : (
        <p>UPI {account.vpaMasked}</p>
      )}
      <p>PAN ending {account.panLast4}</p>
      {account.status === "FAILED" && account.failureReason && <p className="text-error">{account.failureReason}</p>}
      {account.panNameMatch === false && <p className="text-muted-foreground">The name on the PAN does not match the name on the account.</p>}
      {inCooldown(account) && <p className="text-muted-foreground">Payouts are paused until {dateTimeOf(account.cooldownEndsAt)}.</p>}
    </div>
  );
}

/**
 * Sets the payout account. Needs the step-up code, which the API client asks for. The PAN and account number live in this form's state
 * only: they are sent once, never put in a cache, storage, URL or log, and the form is emptied when the save succeeds.
 */
export function PayoutAccountCard({ account }: { account: PayoutAccount | null }) {
  const base = useId();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<AccountForm>(EMPTY);
  const [problems, setProblems] = useState<AccountProblems>({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof AccountForm>(key: K, value: AccountForm[K]) => setValues((v) => ({ ...v, [key]: value }));
  const ids = { type: `${base}-type`, ifsc: `${base}-ifsc`, number: `${base}-number`, name: `${base}-name`, vpa: `${base}-vpa`, pan: `${base}-pan` };
  const bad = (name: keyof AccountProblems) => (problems[name] ? true : undefined);
  const why = (name: keyof AccountProblems, id: string) => (problems[name] ? `${id}-error` : undefined);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setSaved(false);
    setError(null);
    const built = buildAccount(values);
    if (built.problems) return setProblems(built.problems);
    setProblems({});
    setPending(true);
    try {
      // Not a mutation: a mutation would keep the request body in the query client's memory after the call.
      const next = unwrap(await api.PUT("/v1/wallet/payout-account", { body: built.body })) as PayoutAccount;
      queryClient.setQueryData<CurrentAccount>(walletKeys.account, { account: next });
      setValues(EMPTY);
      setSaved(true);
    } catch (e) {
      setError(payoutErrorText(e));
    } finally {
      setPending(false);
    }
  }

  const field = (name: keyof AccountProblems, id: string) => (problems[name] ? <p id={`${id}-error`} className="text-sm text-error">{problems[name]}</p> : null);

  return (
    <section aria-label="Payout account" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-display text-xl font-bold">Payout account</h2>
      {account ? <Current account={account} /> : <p className="text-sm text-muted-foreground">No payout account yet. Add one to withdraw.</p>}
      {saved && (
        <p role="status" className="text-sm">
          Saved. We check the account first, and payouts pause for a day after a change.
        </p>
      )}

      <form onSubmit={onSubmit} noValidate autoComplete="off" className="flex flex-col gap-3 border-t border-border pt-3" aria-label={account ? "Change payout account" : "Add payout account"}>
        <p className="text-sm font-medium">{account ? "Change payout account" : "Add payout account"}</p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.type}>Pay out to</Label>
          <Select id={ids.type} value={values.type} onChange={(e) => set("type", e.target.value as AccountForm["type"])}>
            <option value="BANK">Bank account</option>
            <option value="UPI">UPI id</option>
          </Select>
        </div>
        {values.type === "BANK" ? (
          <>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.ifsc}>IFSC</Label>
              <Input id={ids.ifsc} value={values.ifsc} autoComplete="off" autoCapitalize="characters" aria-invalid={bad("ifsc")} aria-describedby={why("ifsc", ids.ifsc)} className="h-11 text-base md:h-9" onChange={(e) => set("ifsc", e.target.value)} />
              {field("ifsc", ids.ifsc)}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.number}>Account number</Label>
              <Input id={ids.number} inputMode="numeric" value={values.accountNumber} autoComplete="off" aria-invalid={bad("accountNumber")} aria-describedby={why("accountNumber", ids.number)} className="h-11 text-base md:h-9" onChange={(e) => set("accountNumber", e.target.value)} />
              {field("accountNumber", ids.number)}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={ids.name}>Name on the account</Label>
              <Input id={ids.name} value={values.holderName} autoComplete="off" aria-invalid={bad("holderName")} aria-describedby={why("holderName", ids.name)} className="h-11 text-base md:h-9" onChange={(e) => set("holderName", e.target.value)} />
              {field("holderName", ids.name)}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={ids.vpa}>UPI id</Label>
            <Input id={ids.vpa} value={values.vpa} autoComplete="off" autoCapitalize="none" aria-invalid={bad("vpa")} aria-describedby={why("vpa", ids.vpa)} className="h-11 text-base md:h-9" onChange={(e) => set("vpa", e.target.value)} />
            {field("vpa", ids.vpa)}
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={ids.pan}>PAN</Label>
          <Input id={ids.pan} value={values.pan} autoComplete="off" autoCapitalize="characters" aria-invalid={bad("pan")} aria-describedby={why("pan", ids.pan)} className="h-11 text-base md:h-9" onChange={(e) => set("pan", e.target.value)} />
          {field("pan", ids.pan)}
          <p className="text-sm text-muted-foreground">Needed for tax. It is sent once and only the last four characters are shown afterwards.</p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}
        <div>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving" : "Save payout account"}
          </Button>
        </div>
      </form>
    </section>
  );
}
