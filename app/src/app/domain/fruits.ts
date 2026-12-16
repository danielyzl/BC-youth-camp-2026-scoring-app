// Fruits: one award (game, tribe, fruit, count) and the Day 4 categories (brief 4 and 6.4).

import { Fruit, FruitRates } from '../core/types';
import { FruitCounts, fruitBonus } from './fruit-bonus';

export const FRUIT_LABELS: Record<Fruit, string> = { grape: 'Grape', apple: 'Apple', watermelon: 'Watermelon' };
export const FRUIT_ORDER: readonly Fruit[] = ['grape', 'apple', 'watermelon'];

export const COUNT_MIN = 1;
export const COUNT_MAX = 9;

/** Day 4: three categories, ranked. 1st gets a grape, 2nd an apple, 3rd a watermelon, last gets none. */
export const DAY4_CATEGORIES: readonly string[] = ['Spiritual Engagement', 'Cheers & Energy', 'Discipline'];
export const DAY4_PRIZES: readonly Fruit[] = ['grape', 'apple', 'watermelon'];

/** "+5%" from a rate of 0.05. */
export function ratePct(rate: number): string {
  return `+${Math.round(rate * 1000) / 10}%`;
}

/** "1 grape", "2 apples". */
export function fruitCount(count: number, fruit: Fruit): string {
  return `${count} ${fruit}${count === 1 ? '' : 's'}`;
}

/** Why Award fruit is off, in the words the button shows, or null when it can be sent. */
export function oneAwardProblem(gameId: string, tribeId: string | null, fruit: Fruit | null): string | null {
  if (!gameId) return 'Choose a game';
  if (!tribeId) return 'Choose a tribe';
  if (!fruit) return 'Choose a fruit';
  return null;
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

/** Day 4 "Award fruits" is off until 3 tribes are placed. */
export function day4Problem(placed: number): string | null {
  const left = DAY4_PRIZES.length - placed;
  return left > 0 ? `Place ${left} more tribe${left === 1 ? '' : 's'}` : null;
}
