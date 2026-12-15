// Adjust points (Scores > Other > Adjust points): one-off additions or subtractions for a tribe.

export type AdjustSign = 'add' | 'sub';

export const REASON_MIN = 3;
export const REASON_MAX = 200;

export interface AdjustDraft {
  tribeId: string | null;
  sign: AdjustSign;
  /** What is typed in the seeds field. */
  amount: string;
  reason: string;
}

/** The typed amount as a whole number of seeds (at least 1), or null when it is not one. */
export function parseAmount(amount: string): number | null {
  const text = amount.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}

/** Signed delta from the toggle and the amount: Add 20 -> 20, Take away 20 -> -20. 0 when the amount is not valid. */
export function signedDelta(sign: AdjustSign, amount: string): number {
  const n = parseAmount(amount);
  if (n === null) return 0;
  return sign === 'sub' ? -n : n;
}

/**
 * Why Apply adjustment is off, in the words the button shows, or null when it can be sent.
 * "Choose a tribe", "Enter how many seeds", "Add a reason", or the reason is too long.
 */
export function adjustmentProblem(d: AdjustDraft): string | null {
  if (!d.tribeId) return 'Choose a tribe';
  if (parseAmount(d.amount) === null) return 'Enter how many seeds';
  const reason = d.reason.trim();
  if (reason.length < REASON_MIN) return 'Add a reason';
  if (reason.length > REASON_MAX) return `Shorten the reason to ${REASON_MAX} characters`;
  return null;
}

/** "Living Water seed total: 490 to 510", or '' until a tribe and a valid amount are chosen. */
export function adjustmentPreview(tribeName: string | null, subtotal: number | null, sign: AdjustSign, amount: string): string {
  const delta = signedDelta(sign, amount);
  if (!tribeName || subtotal === null || delta === 0) return '';
  return `${tribeName} seed total: ${subtotal} to ${subtotal + delta}`;
}

/** +20 / −20 (a real minus sign). */
export function signedSeeds(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}
