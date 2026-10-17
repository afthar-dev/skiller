import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { formatApiError } from "../lib/api";
import { Button } from "./ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "./ui/input-otp";

const OTP_LENGTH = 6;
// The backend allows one resend per 60 seconds and answers 429-style errors
// before that, so the button waits out the same window.
const RESEND_COOLDOWN = 60;
// Backend limits, mirrored so the screen can explain them. After this many
// wrong guesses the backend refuses even the right code, but still answers
// "Invalid or expired OTP", so the count is kept here.
const MAX_ATTEMPTS = 5;
const EXPIRY_MINUTES = 5;

export const errorText = (err, fallback) =>
  (err?.response ? formatApiError(err.response.data?.detail) : err?.message) ||
  fallback;

/**
 * Code entry for login, registration and password reset. The backend has
 * already emailed a 6-digit code; nothing happens until onVerify succeeds.
 */
export default function OtpStep({
  email,
  title,
  description,
  onVerify,
  onResend,
  onBack,
  backLabel = "Use a different email",
}) {
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN);
  const [failures, setFailures] = useState(0);
  const locked = failures >= MAX_ATTEMPTS;
  const inputRef = useRef(null);

  // The input is disabled while a code is checked, which drops focus. Put it
  // back afterwards so a wrong code can be retyped without tapping the boxes.
  useEffect(() => {
    if (!verifying) inputRef.current?.focus();
  }, [verifying]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const verify = async (value = code) => {
    if (value.length !== OTP_LENGTH || verifying || locked) return;
    setVerifying(true);
    try {
      await onVerify(value);
    } catch (err) {
      // Only a 400 is a wrong or expired code; network and server errors
      // don't use up an attempt on the backend, so they don't count here.
      const wrongCode = err?.response?.status === 400;
      const nextFailures = wrongCode ? failures + 1 : failures;
      setFailures(nextFailures);
      toast.error(
        nextFailures >= MAX_ATTEMPTS
          ? "Too many wrong codes. Request a new one to keep going."
          : errorText(err, "That code didn't work. Please try again."),
      );
      setCode("");
    } finally {
      setVerifying(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await onResend();
      toast.success("New code sent. Check your inbox.");
      setCode("");
      setFailures(0);
      setCooldown(RESEND_COOLDOWN);
    } catch (err) {
      toast.error(errorText(err, "Could not send a new code."));
    } finally {
      setResending(false);
    }
  };

  return (
    <div data-testid="otp-step">
      <div className="mb-4 inline-flex rounded-2xl bg-primary/10 p-3 text-primary">
        <MailCheck size={22} />
      </div>
      <h1 className="font-display text-3xl font-bold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {description || (
          <>
            We sent a 6-digit code to{" "}
            <span className="font-semibold text-foreground">{email}</span>.
          </>
        )}
      </p>

      <form
        className="mt-8 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          verify();
        }}
      >
        <InputOTP
          ref={inputRef}
          maxLength={OTP_LENGTH}
          value={code}
          onChange={(value) => {
            const digits = value.replace(/\D/g, "");
            setCode(digits);
            // Submit as soon as the last digit lands; saves a click on phones.
            if (digits.length === OTP_LENGTH) verify(digits);
          }}
          disabled={verifying || locked}
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          data-testid="otp-input"
        >
          <InputOTPGroup>
            {Array.from({ length: OTP_LENGTH }, (_, index) => (
              <InputOTPSlot key={index} index={index} className="h-12 w-11 text-lg" />
            ))}
          </InputOTPGroup>
        </InputOTP>

        {locked ? (
          <p
            className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive"
            data-testid="otp-locked"
          >
            That code is locked after {MAX_ATTEMPTS} wrong tries. Tap{" "}
            <span className="font-semibold">Resend code</span> to get a new one.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Codes expire after {EXPIRY_MINUTES} minutes. Check your spam folder
            if it doesn't arrive.
          </p>
        )}

        <Button
          type="submit"
          disabled={verifying || locked || code.length !== OTP_LENGTH}
          className="h-11 w-full rounded-full"
          data-testid="otp-submit"
        >
          {verifying && <Loader2 size={16} className="mr-2 animate-spin" />}
          {verifying ? "Checking…" : "Verify"}
        </Button>
      </form>

      <div className="mt-4 flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
          data-testid="otp-back"
        >
          <ArrowLeft size={14} /> {backLabel}
        </button>
        <button
          type="button"
          onClick={resend}
          disabled={cooldown > 0 || resending}
          className="font-semibold text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          data-testid="otp-resend"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
        </button>
      </div>
    </div>
  );
}
