export type DayRange = { from: string; to: string };

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MAX_DAYS = 366;

export const PRESETS = [
  { days: 7, label: "Last 7 days" },
  { days: 30, label: "Last 30 days" },
  { days: 90, label: "Last 90 days" },
] as const;

/** Today's date in India (YYYY-MM-DD): the API counts days in IST. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

/** The last `days` days, today included. */
export function presetRange(days: number, now: Date = new Date()): DayRange {
  const to = istToday(now);
  return { from: new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * DAY_MS).toISOString().slice(0, 10), to };
}

/** Null when the range can be asked for, otherwise what to tell the person. */
export function validRange(range: DayRange): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(range.from) || !/^\d{4}-\d{2}-\d{2}$/.test(range.to)) return "Choose both a first and a last day.";
  if (range.from > range.to) return "The first day must be on or before the last day.";
  if (dayNumber(range.to) - dayNumber(range.from) > MAX_DAYS) return `Choose at most ${MAX_DAYS} days.`;
  return null;
}
