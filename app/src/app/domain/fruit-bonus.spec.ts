import { fruitBonus, fruitMultiplier } from './fruit-bonus';

const RATES = { grape: 0.05, apple: 0.03, watermelon: 0.01 };

describe('fruit bonus', () => {
  it('3 grapes + 1 apple on a subtotal of 100 gives x1.18 and +18 (brief example)', () => {
    const counts = { grape: 3, apple: 1, watermelon: 0 };
    expect(fruitMultiplier(counts, RATES)).toBe(1.18);
    expect(fruitBonus(100, counts, RATES)).toBe(18);
  });

  it('no fruit gives no bonus', () => {
    const none = { grape: 0, apple: 0, watermelon: 0 };
    expect(fruitMultiplier(none, RATES)).toBe(1);
    expect(fruitBonus(490, none, RATES)).toBe(0);
  });

  it('rounds the bonus to the nearest seed', () => {
    // 490 x 0.08 = 39.2 -> 39; 408 x 0.10 = 40.8 -> 41
    expect(fruitBonus(490, { grape: 1, apple: 1, watermelon: 0 }, RATES)).toBe(39);
    expect(fruitBonus(408, { grape: 2, apple: 0, watermelon: 0 }, RATES)).toBe(41);
  });
});
