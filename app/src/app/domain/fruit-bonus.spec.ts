import { fruitBonus, fruitMultiplier } from './fruit-bonus';

const RATES = { peach: 0.05, strawberry: 0.03, orange: 0.01 };

describe('fruit bonus', () => {
  it('3 peaches + 1 strawberry on a subtotal of 100 gives x1.18 and +18 (brief example)', () => {
    const counts = { peach: 3, strawberry: 1, orange: 0 };
    expect(fruitMultiplier(counts, RATES)).toBe(1.18);
    expect(fruitBonus(100, counts, RATES)).toBe(18);
  });

  it('no fruit gives no bonus', () => {
    const none = { peach: 0, strawberry: 0, orange: 0 };
    expect(fruitMultiplier(none, RATES)).toBe(1);
    expect(fruitBonus(490, none, RATES)).toBe(0);
  });

  it('rounds the bonus to the nearest seed', () => {
    // 490 x 0.08 = 39.2 -> 39; 408 x 0.10 = 40.8 -> 41
    expect(fruitBonus(490, { peach: 1, strawberry: 1, orange: 0 }, RATES)).toBe(39);
    expect(fruitBonus(408, { peach: 2, strawberry: 0, orange: 0 }, RATES)).toBe(41);
  });
});
