"use client";

import { Send } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { newClientId } from "./client-id";
import { isNotAllowed, messagingError, NOT_ALLOWED_TEXT } from "./errors";
import { MESSAGE_MAX } from "./types";

/** From this many characters left the counter is read out. */
const NEAR_LIMIT = 200;

type Props = {
  /**
   * Sends the text. Throws when it did not go; the text then stays here with a Retry. Resolves null when a send was already running.
   * `clientMessageId` names this attempt: the same one on a retry, a new one once the text was edited or sent.
   */
  onSend: (text: string, clientMessageId: string) => Promise<unknown>;
  /** Disables writing for a reason the screen knows (someone you blocked). */
  disabledText?: string | null;
  label?: string;
  autoFocus?: boolean;
  /** The words on the button; the default is Send. */
  action?: string;
};

/**
 * The box under a thread. The counter follows the API's 4,000-character limit; a send that fails keeps the text and offers Retry (the
 * retry never doubles a message that had in fact arrived). When the API says the person cannot be messaged, it says so once, neutrally,
 * and the box turns off.
 */
export function Composer({ onSend, disabledText = null, label = "Message", autoFocus, action = "Send" }: Props) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "failed" | "blocked">("idle");
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const id = useId();
  const counterId = `${id}-count`;
  const attemptId = useRef<string | null>(null);

  const length = text.length;
  const over = length > MESSAGE_MAX;
  const empty = text.trim().length === 0;
  const off = state === "blocked" || disabledText !== null;
  const left = MESSAGE_MAX - length;
  // Screen readers hear the count only when it matters, not on every keystroke.
  const announcement = left < 0 ? `${(-left).toLocaleString("en")} characters too many` : left <= NEAR_LIMIT ? `${left.toLocaleString("en")} characters left` : "";
  const reason = disabledText ?? (state === "blocked" ? NOT_ALLOWED_TEXT : null);

  async function submit() {
    if (busy.current || off || over || empty) return;
    busy.current = true;
    setState("sending");
    setError(null);
    const sent = text;
    try {
      attemptId.current ??= newClientId();
      await onSend(sent, attemptId.current);
      attemptId.current = null;
      // Only what was sent is cleared: text typed while the send was in flight is a new message and stays.
      setText((now) => (now === sent ? "" : now));
      setState("idle");
    } catch (e) {
      if (isNotAllowed(e)) setState("blocked");
      else {
        setState("failed");
        setError(messagingError(e));
      }
    } finally {
      busy.current = false;
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-2"
    >
      {reason && (
        <p role="status" className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
          {reason}
        </p>
      )}
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        id={id}
        value={text}
        disabled={off}
        autoFocus={autoFocus}
        rows={2}
        aria-describedby={counterId}
        aria-invalid={over || undefined}
        placeholder="Write a message"
        className="min-h-14 resize-none"
        onChange={(e) => {
          setText(e.target.value);
          attemptId.current = null; // edited: it is a new message now, not a retry
          if (state === "failed") setState("idle");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void submit();
          }
        }}
      />
      {state === "failed" && error && (
        <p role="alert" className="text-sm text-error">
          {error} Your message is still here.
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <span id={counterId} className={over ? "text-sm font-medium text-error" : "text-sm text-muted-foreground"}>
          {length.toLocaleString("en")} / {MESSAGE_MAX.toLocaleString("en")}
        </span>
        <span data-testid="count-announcement" aria-live="polite" className="sr-only">
          {announcement}
        </span>
        <Button type="submit" className="h-11 min-w-24" disabled={off || over || empty || state === "sending"}>
          <Send aria-hidden /> {state === "sending" ? "Sending" : state === "failed" ? "Retry" : action}
        </Button>
      </div>
    </form>
  );
}
