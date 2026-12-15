import { FruitRates } from '../core/types';
import { FruitCounts, fruitBonus, fruitMultiplier } from './fruit-bonus';

export interface TotalsInput {
  /** Seeds from tribe-scored games plus both groups' seeds from group-scored games. */
  games: number;
  daily: number;
  /** Sum of card seed changes from plays that have been sent. */
  cards: number;
  /** Sum of active adjustments (v1.1). */
  adjustments: number;
  finale: number;
  fruits: FruitCounts;
}

export interface TotalsResult {
  subtotal: number;
  multiplier: number;
  bonus: number;
  total: number;
}

/**
 * subtotal = games + daily + cards + adjustments ("Before fruit bonus")
 * bonus    = round(subtotal x (multiplier - 1))
 * total    = subtotal + bonus + finale
 * The server computes the real totals; the app uses this for previews and the mock.
 */
export function computeTotals(input: TotalsInput, rates: FruitRates): TotalsResult {
  const subtotal = input.games + input.daily + input.cards + input.adjustments;
  const multiplier = fruitMultiplier(input.fruits, rates);
  const bonus = fruitBonus(subtotal, input.fruits, rates);
  return { subtotal, multiplier, bonus, total: subtotal + bonus + input.finale };
}
