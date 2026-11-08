const DAY_MS = 24 * 60 * 60 * 1000;
/** The platform's refund window. The API enforces it (and the 30% progress rule); this only decides whether to offer the button. */
export const REFUND_WINDOW_DAYS = 7;

export function isRefundWindowOpen(order: { status: string; paidAt: string | null }, now: Date = new Date()): boolean {
  if (order.status !== "PAID" || !order.paidAt) return false;
  const paid = new Date(order.paidAt).getTime();
  return !Number.isNaN(paid) && now.getTime() <= paid + REFUND_WINDOW_DAYS * DAY_MS;
}
