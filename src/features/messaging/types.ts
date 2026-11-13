import type { components } from "@/lib/api";

export type Message = components["schemas"]["Message"];
export type Conversation = components["schemas"]["Conversation"];
export type MessageStreamEvent = components["schemas"]["MessageStreamEvent"];

/** The API's limit on one message. The counter and the send button follow it; the API stays the judge. */
export const MESSAGE_MAX = 4000;

/** Oldest first: by the API's timestamp, then by id for messages made in the same instant. */
export function compareMessages(a: Message, b: Message): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}
