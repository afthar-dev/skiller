import { onSessionEnded } from "@/features/auth";
import { resetMessaging } from "./store";
import { stopMessageStream } from "./use-message-stream";

// A thread is the last member's own: when a session ends the stream closes and the next person at this computer starts clean.
// Imported by index.ts, so it is in place wherever the messaging feature is used.
onSessionEnded(() => {
  stopMessageStream();
  resetMessaging();
});
