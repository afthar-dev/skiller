"use client";

import { REGEXP_ONLY_DIGITS } from "input-otp";
import type { Ref } from "react";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onComplete: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
  invalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
};

/** Six digit code entry: one box per digit, paste friendly, announces itself as a single field. */
export function CodeInput({ value, onChange, onComplete, inputRef, invalid, describedBy, autoFocus }: Props) {
  return (
    <InputOTP
      ref={inputRef}
      maxLength={6}
      value={value}
      onChange={onChange}
      onComplete={onComplete}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="one-time-code"
      pushPasswordManagerStrategy="none"
      autoFocus={autoFocus}
      aria-label="6-digit code"
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      containerClassName="justify-center gap-2"
    >
      <InputOTPGroup className="gap-2">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <InputOTPSlot
            key={i}
            index={i}
            aria-invalid={invalid || undefined}
            className="h-14 w-11 rounded-lg border border-input text-xl font-semibold first:rounded-lg first:border-l last:rounded-lg sm:w-12"
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
