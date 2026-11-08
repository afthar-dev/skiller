/**
 * Formats a decimal string of paise as rupees, Indian digit grouping, using BigInt only: money is never a JavaScript number.
 * The app shows what the API returns; it never computes a price. `free` turns zero into "Free".
 */
const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

export function formatPaise(paise: string, opts: { free?: boolean } = {}): string {
  if (!/^\d+$/.test(paise)) throw new Error(`Not an amount in paise: ${JSON.stringify(paise)}`);
  const total = BigInt(paise);
  if (total === ZERO && opts.free) return "Free";
  const rupees = (total / HUNDRED).toString();
  const rest = Number(total % HUNDRED); // 0..99, safe
  const head = rupees.slice(0, -3);
  const grouped = (head ? head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + rupees.slice(-3);
  const fraction = rest === 0 ? "" : `.${String(rest).padStart(2, "0")}`;
  return `₹${grouped}${fraction}`;
}
