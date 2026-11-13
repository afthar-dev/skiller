/**
 * "499" or "499.5" or "499.50" to paise ("49950"), from the characters typed, never through a number. Null when it is not an amount in rupees.
 * Whether the amount is allowed (free, or within the platform's range) is for the API to say.
 */
export function rupeesToPaise(text: string): string | null {
  const match = /^\s*(\d{1,9})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  return `${match[1]}${(match[2] ?? "").padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
}

/** "49950" to "499.50"; whole rupees drop the fraction ("49900" to "499"). For filling a price field with what the API holds. */
export function paiseToRupees(paise: string): string {
  const padded = paise.padStart(3, "0");
  const whole = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(-2);
  return fraction === "00" ? whole : `${whole}.${fraction}`;
}
