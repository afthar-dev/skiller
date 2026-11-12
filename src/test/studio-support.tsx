import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { Mock } from "vitest";
import type { Curriculum, Lesson, Section, StudioCourse } from "@/features/studio-courses";

// Helpers for the studio tests only; nothing in the app imports this file.

export type ApiMock = Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", Mock>;

export const ok = (data: unknown, status = 200) => ({ data, response: { status } });
export const gone = () => ({ data: undefined, response: { status: 204 } });
export const fail = (status: number, code: string, details: unknown = null, message = "m") => ({ error: { error: { code, message, details }, requestId: "req-1" }, response: { status } });

export type Handler = (opts: { params?: { path?: Record<string, string>; query?: Record<string, string> }; body?: unknown }) => unknown;

/** Answers api calls by "METHOD /path". A call nobody planned fails the test loudly. */
export function wire(api: ApiMock, routes: Record<string, Handler>): void {
  for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"] as const) {
    api[method].mockReset();
    api[method].mockImplementation(async (path: string, opts: Parameters<Handler>[0]) => {
      const handler = routes[`${method} ${path}`];
      if (!handler) throw new Error(`Unplanned api call: ${method} ${path}`);
      return handler(opts ?? {});
    });
  }
}

export function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrap = (node: ReactElement) => <QueryClientProvider client={client}>{node}</QueryClientProvider>;
  const result = render(wrap(ui));
  return { ...result, client, rerenderWithClient: (node: ReactElement) => result.rerender(wrap(node)) };
}

export const course = (over: Partial<StudioCourse> = {}): StudioCourse => ({
  id: "c1",
  ownerType: "USER",
  ownerId: "u1",
  slug: "intro-to-motion",
  slugLocked: false,
  title: "Intro to Motion",
  subtitle: "Make things move",
  description: "Learn the basics.",
  categoryId: "cat1",
  level: "ALL",
  language: "en",
  tags: ["motion", "design"],
  pricePaise: "49900",
  thumbnailAssetId: null,
  promoVideoAssetId: null,
  status: "DRAFT",
  flaggedAt: null,
  flagReason: null,
  submittedAt: null,
  rejectionReason: null,
  publishedAt: null,
  createdById: "u1",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ratingAvg: null,
  ratingCount: 0,
  enrolmentCount: 0,
  ...over,
});

export const lesson = (id: string, sectionId: string, over: Partial<Lesson> = {}): Lesson => ({
  id,
  sectionId,
  title: id,
  type: "ARTICLE",
  position: 0,
  isFreePreview: false,
  isRequired: true,
  videoAssetId: null,
  durationSec: null,
  articleBody: null,
  resourceAssetId: null,
  quizId: null,
  ...over,
});

export const section = (id: string, title: string, lessons: Lesson[]): Section => ({ id, title, position: 0, lessons });

export const curriculum = (version = "v1"): Curriculum => ({
  version,
  sections: [
    section("s1", "Basics", [lesson("l1", "s1", { title: "Intro", type: "VIDEO" }), lesson("l2", "s1", { title: "Read me", type: "ARTICLE", articleBody: "Hello" })]),
    section("s2", "Advanced", [lesson("l3", "s2", { title: "Slides", type: "RESOURCE" }), lesson("l4", "s2", { title: "Check", type: "QUIZ" })]),
  ],
});

export const categories = () => ({ items: [{ id: "cat1", slug: "design", name: "Design", position: 0, isActive: true }, { id: "cat2", slug: "music", name: "Music", position: 1, isActive: true }] });

export const plan = (used: number | null, limit: number | null) => ({
  subscriptionId: null,
  plan: { key: "free", versionId: "v1", commissionBps: 2000 },
  status: "ACTIVE",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  graceEndsAt: null,
  scheduledPlanVersionId: null,
  limits: { max_published_courses: limit },
  usage: { max_published_courses: { used, limit, unit: "count" } },
});

/** What the mocked upload hook returns for a field. */
export const upload = (state: "idle" | "uploading" | "processing" | "ready" | "failed", assetId: string | null = null) => ({
  start: () => {},
  cancel: () => {},
  reset: () => {},
  progress: state === "ready" ? 1 : 0,
  state,
  assetId,
  error: null,
  urls: null,
});
