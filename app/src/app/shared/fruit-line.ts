import { TribeStanding } from '../core/types';

function count(n: number, one: string, many: string): string {
  return n ? `${n} ${n === 1 ? one : many}` : '';
}

/** "1 grape, 1 apple (+39)" or "No fruits yet". */
export function fruitLine(t: Pick<TribeStanding, 'grapes' | 'apples' | 'watermelons' | 'fruitBonus'>): string {
  const parts = [
    count(t.grapes, 'grape', 'grapes'),
    count(t.apples, 'apple', 'apples'),
    count(t.watermelons, 'watermelon', 'watermelons'),
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ')} (+${t.fruitBonus})` : 'No fruits yet';
}
