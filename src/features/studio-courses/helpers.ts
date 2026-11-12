import { ApiError, fieldErrors, friendlyMessage } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import type { StudioCourse } from "./types";

export type MarkdownIssue = { line: number; kind: "html" | "link"; value: string };

/** The problems the API found in Markdown (`422 MARKDOWN_UNSAFE`, `details.issues`), or null when the error is something else. */
export function markdownIssues(error: unknown): MarkdownIssue[] | null {
  if (!(error instanceof ApiError) || error.code !== "MARKDOWN_UNSAFE") return null;
  const issues = (error.details as { issues?: unknown } | null)?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.flatMap((i): MarkdownIssue[] => {
    const issue = i as Partial<MarkdownIssue> | null;
    return issue && typeof issue.line === "number" ? [{ line: issue.line, kind: issue.kind === "link" ? "link" : "html", value: String(issue.value ?? "") }] : [];
  });
}

/** What the member sees for a course: a draft the moderator sent back is "Rejected" and carries the reason. */
export type StatusView = { key: "draft" | "rejected" | "in_review" | "published" | "archived"; label: string };

export function statusOf(course: Pick<StudioCourse, "status" | "rejectionReason">): StatusView {
  switch (course.status) {
    case "IN_REVIEW":
      return { key: "in_review", label: "In review" };
    case "PUBLISHED":
      return { key: "published", label: "Published" };
    case "ARCHIVED":
      return { key: "archived", label: "Archived" };
    default:
      return course.rejectionReason ? { key: "rejected", label: "Rejected" } : { key: "draft", label: "Draft" };
  }
}

/** Content is locked while a moderator may be reading the course. */
export const isLocked = (course: Pick<StudioCourse, "status">) => course.status === "IN_REVIEW";

/**
 * "499" or "499.5" or "499.50" to paise ("49950"), from the characters typed, never through a number. Null when it is not an amount in rupees.
 * Whether the amount is allowed (free, or within the platform's range) is for the API to say.
 */
export function rupeesToPaise(text: string): string | null {
  const match = /^\s*(\d{1,9})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  const paise = `${match[1]}${(match[2] ?? "").padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
  return paise;
}

/** "49950" to "499.50"; whole rupees drop the fraction ("49900" to "499"). For filling the price field with what the API holds. */
export function paiseToRupees(paise: string): string {
  const padded = paise.padStart(3, "0");
  const whole = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(-2);
  return fraction === "00" ? whole : `${whole}.${fraction}`;
}

export type PublishReason = { code: string; message: string };

/** The checklist from `422 COURSE_NOT_PUBLISHABLE`, or null when the error is something else. */
export function publishReasons(error: unknown): PublishReason[] | null {
  if (!(error instanceof ApiError) || error.code !== "COURSE_NOT_PUBLISHABLE") return null;
  const reasons = (error.details as { reasons?: unknown } | null)?.reasons;
  if (!Array.isArray(reasons)) return [];
  return reasons.flatMap((r): PublishReason[] => {
    const reason = r as Partial<PublishReason> | null;
    return reason && typeof reason.message === "string" ? [{ code: String(reason.code ?? ""), message: reason.message }] : [];
  });
}

const API_WORDS = new Set(["CURRICULUM_LIMIT", "QUIZ_INVALID", "COURSE_STATE_INVALID", "COURSE_QUIZ_REQUIRED", "LESSON_NOT_QUIZ", "LESSON_FIELD_INVALID", "MEDIA_NOT_READY", "SLUG_TAKEN", "SLUG_LOCKED"]);

/** A sentence for an error from a studio call. The API words its own rule refusals for people (limits, states); the rest is generic. */
export function studioErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "MARKDOWN_UNSAFE":
        return "Some of this text is not allowed. See the lines below.";
      case "COURSE_IN_REVIEW":
        return "This course is in review and cannot be edited. Withdraw it to make changes.";
      case "ORDER_INVALID":
      case "ORDER_STALE":
        return "The curriculum changed somewhere else.";
      case "ENTITLEMENT_LIMIT_REACHED":
        return "Your plan's limit has been reached. Upgrade your plan to continue.";
      case "COURSE_PRICE_INVALID": {
        const d = error.details as { minPaise?: unknown; maxPaise?: unknown } | null;
        return typeof d?.minPaise === "string" && typeof d?.maxPaise === "string" && /^\d+$/.test(d.minPaise) && /^\d+$/.test(d.maxPaise)
          ? `A course is free or costs between ${formatPaise(d.minPaise)} and ${formatPaise(d.maxPaise)}.`
          : error.message;
      }
      case "VALIDATION_FAILED": {
        const first = Object.values(fieldErrors(error))[0];
        return first ?? friendlyMessage(error);
      }
      default:
        if (API_WORDS.has(error.code)) return error.message;
    }
  }
  return friendlyMessage(error);
}
