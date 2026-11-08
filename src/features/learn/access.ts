import { ApiError } from "@/lib/api";

/** The API says "not yours" as 403 (public course, not enrolled / refunded) or 404 (hidden or unknown course or lesson). */
export function isNoAccess(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}
