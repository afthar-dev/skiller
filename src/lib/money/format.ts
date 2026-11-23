/**
 * Formats a decimal string of paise as rupees, Indian digit grouping, using BigInt only: money is never a JavaScript number.
 * The app shows what the API returns; it never computes a price. `free` turns zero into "Free".
 */
const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

export function formatPaise(paise: string, opts: { free?: boolean } = {}): string {
  if (!/^-?\d+$/.test(paise)) throw new Error(`Not an amount in paise: ${JSON.stringify(paise)}`);
  // A net movement can be negative (platform-funded discounts, refund reversals): format the magnitude and put the sign in front.
  if (paise.startsWith("-")) {
    const magnitude = paise.slice(1);
    return /[1-9]/.test(magnitude) ? `-${formatPaise(magnitude)}` : formatPaise("0", opts);
  }
  const total = BigInt(paise);
  if (total === ZERO && opts.free) return "Free";
  const rupees = (total / HUNDRED).toString();
  const rest = Number(total % HUNDRED); // 0..99, safe
  const head = rupees.slice(0, -3);
  const grouped = (head ? head.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + rupees.slice(-3);
  const fraction = rest === 0 ? "" : `.${String(rest).padStart(2, "0")}`;
  return `₹${grouped}${fraction}`;
}

/** Paise as a plain rupee decimal with two places ("49950" -> "499.50"), for machine-readable data such as schema.org offers. */
export function paiseToRupeeDecimal(paise: string): string {
  if (!/^\d+$/.test(paise)) throw new Error(`Not an amount in paise: ${JSON.stringify(paise)}`);
  const padded = paise.padStart(3, "0");
  return `${padded.slice(0, -2).replace(/^0+(?=\d)/, "")}.${padded.slice(-2)}`;
}

/** Like `formatPaise`, for amounts that can be negative (a balance after a refund, a ledger debit): "-49950" is "-₹499.50". */
export function formatSignedPaise(paise: string): string {
  if (!/^-?\d+$/.test(paise)) throw new Error(`Not an amount in paise: ${JSON.stringify(paise)}`);
  const negative = paise.startsWith("-");
  const text = formatPaise(negative ? paise.slice(1) : paise);
  return negative && /[1-9]/.test(paise) ? `-${text}` : text;
}

/** Basis points as a percentage, by digits: 2000 is "20", 1250 is "12.5", 5 is "0.05". */
export function bpsToPercent(bps: number | string): string {
  const text = String(bps);
  if (!/^\d+$/.test(text)) throw new Error(`Not basis points: ${JSON.stringify(text)}`);
  const padded = text.padStart(3, "0");
  const whole = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(-2).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}
