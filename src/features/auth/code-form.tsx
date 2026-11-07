"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { api, friendlyMessage, isDeadCode, unwrap } from "@/lib/api";
import { CodeInput } from "./code-input";

const RESEND_SECONDS = 30;

export type VerifyResult = { accessToken: string; user: { id: string; email: string; isNew: boolean } };

type Props = {
  email: string;
  challengeId: string;
  /** Called with the verified session. Throw to show an error and let the user try again. */
  onVerified: (result: VerifyResult) => void | Promise<void>;
  /** Called with the new challenge id after Resend. */
  onChallenge: (challengeId: string) => void;
  onBack?: () => void;
};

export function CodeForm({ email, challengeId, onVerified, onChallenge, onBack }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const inputRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  const cooling = secondsLeft > 0;
  useEffect(() => {
    if (!cooling) return;
    const id = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooling]);

  function resetBoxes() {
    setValue("");
    inputRef.current?.focus();
  }

  async function submit(code: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = unwrap(await api.POST("/v1/auth/otp/verify", { body: { challengeId, code } })) as VerifyResult;
      await onVerified(result);
    } catch (e) {
      setError(friendlyMessage(e));
      // An expired or locked code cannot be retried: let the member ask for a new one now instead of waiting out the cooldown.
      if (isDeadCode(e)) setSecondsLeft(0);
      resetBoxes();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function resend() {
    setResending(true);
    setError(null);
    try {
      const res = unwrap(await api.POST("/v1/auth/otp/request", { body: { email } }));
      onChallenge(res.challengeId);
      setSecondsLeft(RESEND_SECONDS);
      resetBoxes();
    } catch (e) {
      setError(friendlyMessage(e));
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        We sent a 6-digit code to <strong className="break-all font-semibold text-foreground">{email}</strong>.
      </p>
      <CodeInput
        value={value}
        onChange={(v) => {
          setValue(v);
          if (error) setError(null);
        }}
        onComplete={(code) => void submit(code)}
        inputRef={inputRef}
        invalid={!!error}
        describedBy={error ? "code-error" : undefined}
        autoFocus
      />
      <div className="min-h-5" aria-live="polite">
        {busy && <p className="text-center text-sm text-muted-foreground">Checking your code</p>}
        {error && (
          <p id="code-error" role="alert" className="text-center text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col items-center gap-1">
        <Button type="button" variant="ghost" onClick={() => void resend()} disabled={cooling || resending || busy}>
          {cooling ? `Resend code in ${secondsLeft}s` : "Resend code"}
        </Button>
        {onBack && (
          <Button type="button" variant="link" onClick={onBack}>
            Use a different email
          </Button>
        )}
      </div>
    </div>
  );
}
