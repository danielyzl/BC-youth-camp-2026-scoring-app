import { Fruit, FruitRates } from '../core/types';

export type FruitCounts = Record<Fruit, number>;

/** multiplier = 1 + sum(count x rate) over fruits. Rates are fractions (0.05 = 5%). */
export function fruitMultiplier(counts: FruitCounts, rates: FruitRates): number {
  const extra = counts.peach * rates.peach + counts.strawberry * rates.strawberry + counts.orange * rates.orange;
  // Round away float noise (0.05 * 3 + 0.03 = 0.18000000000000002).
  return Math.round((1 + extra) * 1e9) / 1e9;
}

/** bonus = round(subtotal x (multiplier - 1)). */
export function fruitBonus(subtotal: number, counts: FruitCounts, rates: FruitRates): number {
  return Math.round(subtotal * (fruitMultiplier(counts, rates) - 1));
}
