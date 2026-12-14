import { FruitRates } from '../core/types';
import { FruitCounts, fruitBonus, fruitMultiplier } from './fruit-bonus';

export interface TotalsInput {
  /** Seeds from tribe-scored games plus both groups' seeds from group-scored games. */
  games: number;
  daily: number;
  /** Sum of applied card seed changes. */
  cards: number;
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
 * subtotal = games + daily + cards ("Before fruit bonus")
 * bonus    = round(subtotal x (multiplier - 1))
 * total    = subtotal + bonus + finale
 * The server computes the real totals; the app uses this for previews and the mock.
 */
export function computeTotals(input: TotalsInput, rates: FruitRates): TotalsResult {
  const subtotal = input.games + input.daily + input.cards;
  const multiplier = fruitMultiplier(input.fruits, rates);
  const bonus = fruitBonus(subtotal, input.fruits, rates);
  return { subtotal, multiplier, bonus, total: subtotal + bonus + input.finale };
}
