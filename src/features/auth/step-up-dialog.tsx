"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, friendlyMessage, isDeadCode, setStepUpHandler, unwrap } from "@/lib/api";
import { CodeInput } from "./code-input";

type State = { open: boolean; loading: boolean; challengeId: string | null; error: string | null };

const CLOSED: State = { open: false, loading: false, challengeId: null, error: null };

let state: State = CLOSED;
let pending: Promise<boolean> | null = null;
let resolvePending: ((ok: boolean) => void) | null = null;
let hosts = 0;
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

function finish(ok: boolean) {
  resolvePending?.(ok);
  pending = null;
  resolvePending = null;
  set(CLOSED);
}

async function fetchChallenge() {
  set({ open: true, loading: true, challengeId: null, error: null });
  try {
    const res = unwrap(await api.POST("/v1/auth/step-up/request"));
    if (pending) set({ ...state, loading: false, challengeId: res.challengeId });
  } catch (e) {
    if (pending) set({ ...state, loading: false, error: friendlyMessage(e) });
  }
}

/**
 * Asks the member for an email code. Resolves true once step-up succeeded, false if they cancel.
 * Concurrent callers share one dialog and one code.
 */
export function requestStepUp(): Promise<boolean> {
  if (pending) return pending;
  if (hosts === 0) return Promise.resolve(false); // no dialog mounted, nobody to ask
  pending = new Promise<boolean>((resolve) => {
    resolvePending = resolve;
  });
  void fetchChallenge();
  return pending;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** Mount once near the root. Registers itself as the api client's step-up handler. */
export function StepUpDialog() {
  const s = useSyncExternalStore(
    subscribe,
    () => state,
    () => CLOSED,
  );
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    hosts++;
    setStepUpHandler(requestStepUp);
    return () => {
      hosts--;
      if (hosts === 0 && pending) finish(false);
    };
  }, []);

  async function verify(code: string) {
    if (!s.challengeId || busy) return;
    setBusy(true);
    setError(null);
    try {
      unwrap(await api.POST("/v1/auth/step-up/verify", { body: { challengeId: s.challengeId, code } }));
      setValue("");
      finish(true);
    } catch (e) {
      // A wrong code is a 400 here; never treat it as a lost session.
      setError(friendlyMessage(e));
      setValue("");
      // An expired or locked code cannot be retried: drop the challenge so "Send code again" appears.
      if (isDeadCode(e)) set({ ...state, challengeId: null });
      else inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  const shownError = error ?? s.error;

  function cancel() {
    setValue("");
    setError(null);
    finish(false);
  }

  function sendAgain() {
    setValue("");
    setError(null);
    void fetchChallenge();
  }

  return (
    <Dialog
      open={s.open}
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm it&apos;s you</DialogTitle>
          <DialogDescription>
            This action needs a quick check. Enter the 6-digit code we emailed you. It stays valid for 5 minutes.
          </DialogDescription>
        </DialogHeader>
        {s.loading ? (
          <p role="status" className="text-center text-sm text-muted-foreground">
            Sending your code
          </p>
        ) : s.challengeId ? (
          <CodeInput
            value={value}
            onChange={(v) => {
              setValue(v);
              if (error) setError(null);
            }}
            onComplete={(code) => void verify(code)}
            inputRef={inputRef}
            invalid={!!error}
            describedBy={shownError ? "step-up-error" : undefined}
            autoFocus
          />
        ) : null}
        {shownError && (
          <p id="step-up-error" role="alert" className="text-center text-sm text-destructive">
            {shownError}
          </p>
        )}
        <DialogFooter>
          {!s.loading && !s.challengeId && (
            <Button type="button" onClick={sendAgain}>
              Send code again
            </Button>
          )}
          <Button type="button" variant="outline" onClick={cancel}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
