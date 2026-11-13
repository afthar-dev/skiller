import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, renderHook } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import type { Conversation, Message } from "./types";

export const ME = "u-me";
export const THEM = "u-them";

export const message = (id: string, over: Partial<Message> = {}): Message => ({
  id,
  conversationId: "c1",
  senderId: THEM,
  body: `text ${id}`,
  status: "VISIBLE",
  // Ids sort like the API's: later id, later time.
  createdAt: `2026-11-13T10:${id.replace(/\D/g, "").padStart(2, "0").slice(-2)}:00.000Z`,
  ...over,
});

export const conversation = (over: Partial<Conversation> = {}): Conversation => ({
  id: "c1",
  gigId: null,
  gig: null,
  paymentNotice: null,
  lastMessageAt: "2026-11-13T10:00:00.000Z",
  unreadCount: 0,
  archived: false,
  counterpart: { id: THEM, handle: "grace", displayName: "Grace Hopper", headline: null, avatarAssetId: null, avatarUrl: null },
  lastMessage: null,
  ...over,
});

export const ok = (data: unknown, status = 200) => ({ data, response: { status } });
export const fail = (status: number, code = "INTERNAL", message = "m") => ({ error: { error: { code, message, details: null }, requestId: "req-1" }, response: { status } });

export function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

export function wrapper(client = makeClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

export const renderWithClient = (ui: ReactElement, client = makeClient()) => ({ client, ...render(ui, { wrapper: wrapper(client) }) });
export const renderHookWithClient = <T,>(hook: () => T, client = makeClient()) => ({ client, ...renderHook(hook, { wrapper: wrapper(client) }) });
