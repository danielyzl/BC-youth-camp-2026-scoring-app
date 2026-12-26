// Fruits, as the camp doc ("Youth Camp 2026", Overall Game Play) awards them. No main game gives fruit.
// Fruit comes from the cheers (Days 1 to 3: 1st a peach, 2nd a strawberry), spiritual engagement (Day 2
// workshop peaches, oranges during Service 2) and the Photosynthesis card
// (card-play.ts). The Fruits form awards any of them ad hoc. Seeds are always awarded on Scores.

import { Fruit, FruitRates } from '../core/types';
import { FruitCounts, fruitBonus } from './fruit-bonus';

export const FRUIT_LABELS: Record<Fruit, string> = { peach: 'Peach', strawberry: 'Strawberry', orange: 'Orange' };
/** Plural forms: "2 peaches", "3 strawberries". */
export const FRUIT_PLURALS: Record<Fruit, string> = { peach: 'peaches', strawberry: 'strawberries', orange: 'oranges' };
export const FRUIT_ORDER: readonly Fruit[] = ['peach', 'strawberry', 'orange'];

export const COUNT_MIN = 1;
export const COUNT_MAX = 9;

// ---- Cheers ----

/** The camp doc's cheer days that give fruit: Day 1 opening, Day 2 Service 2, Day 3 before the race. */
export const CHEER_DAYS: readonly number[] = [1, 2, 3];

/** The Points row a cheer fruit is recorded against, if the server has it (D1_CHEER ...). */
export function cheerGameId(day: number, gameIds: readonly string[]): string | undefined {
  const id = `D${day}_CHEER`;
  return gameIds.includes(id) ? id : undefined;
}

/** The cheer day of a Points row (D2_CHEER gives 2), or null for any other row or a day with no cheer fruit. */
export function cheerDayOfGame(gameId: string): number | null {
  const m = /^D(\d+)_CHEER$/.exec(gameId);
  const day = m ? Number(m[1]) : NaN;
  return CHEER_DAYS.includes(day) ? day : null;
}

// ---- Reasons (the Fruits form is ad hoc: any tribe, any fruit, any count, with what it is for) ----

export interface FruitReason {
  id: string;
  label: string;
  /** The fruit the camp doc names for it, picked for you. Null where it depends (cheer place) or is open. */
  fruit: Fruit | null;
  /** A cheer reason records the fruit against that day's cheer row. */
  cheerDay?: number;
  /** What the screen says about it. */
  hint: string;
}

export const OTHER_NOTE_MIN = 3;
export const OTHER_NOTE_MAX = 120;

const CHEER_HINT = 'The camp doc gives 1st place a peach and 2nd a strawberry. Award each one here; cheer seeds go on Scores.';

export const FRUIT_REASONS: readonly FruitReason[] = [
  ...CHEER_DAYS.map((d) => ({ id: `cheers${d}`, label: `Cheers: Day ${d}`, fruit: null, cheerDay: d, hint: CHEER_HINT })),
  {
    id: 'workshop',
    label: 'Spiritual engagement: Day 2 workshop',
    fruit: 'peach',
    hint: 'The camp doc gives peaches at Ps Adrian’s workshop. Record each peach for the youth’s tribe.',
  },
  {
    id: 'service2',
    label: 'Spiritual engagement: Day 2 Service 2',
    fruit: 'orange',
    hint: 'The camp doc gives 3 oranges during Service 2. Record each orange for the youth’s tribe.',
  },
  { id: 'other', label: 'Other', fruit: null, hint: 'Say what the fruit is for. It shows in the activity list.' },
];

export function reasonOf(id: string): FruitReason {
  return FRUIT_REASONS.find((r) => r.id === id) ?? FRUIT_REASONS[0];
}

export function isReason(id: string | null | undefined): boolean {
  return FRUIT_REASONS.some((r) => r.id === id);
}

/** The note saved with the award: the reason, and for Other what the user typed. */
export function reasonNote(reasonId: string, other: string): string {
  const r = reasonOf(reasonId);
  return r.id === 'other' ? `Other: ${other.trim()}` : r.label;
}

/** Why Award fruit is off, in the words the button shows, or null when it can be sent. */
export function oneAwardProblem(reasonId: string, tribeId: string | null, fruit: Fruit | null, other = ''): string | null {
  if (!reasonId) return 'Choose what it is for';
  if (reasonOf(reasonId).id === 'other' && other.trim().length < OTHER_NOTE_MIN) return 'Say what it is for';
  if (!tribeId) return 'Choose a tribe';
  if (!fruit) return 'Choose a fruit';
  return null;
}

/** "+5%" from a rate of 0.05. */
export function ratePct(rate: number): string {
  return `+${Math.round(rate * 1000) / 10}%`;
}

/** "1 peach", "2 strawberries". */
export function fruitCount(count: number, fruit: Fruit): string {
  return `${count} ${count === 1 ? fruit : FRUIT_PLURALS[fruit]}`;
}

/**
 * The preview line: the tribe's seeds before the fruit bonus, its bonus now and after this award, and
 * the new total. The server computes the real totals; this uses the same formula.
 */
export function oneAwardPreview(
  name: string,
  subtotal: number,
  finale: number,
  counts: FruitCounts,
  fruit: Fruit,
  count: number,
  rates: FruitRates,
): string {
  const before = fruitBonus(subtotal, counts, rates);
  const after = fruitBonus(subtotal, { ...counts, [fruit]: counts[fruit] + count }, rates);
  return (
    `${name}: ${subtotal} seeds before the fruit bonus. ` +
    `Fruit bonus +${before} now, +${after} after this award. New total ${subtotal + after + finale}.`
  );
}
