import { activityWhen, clockTime, fruitLine, signedSeeds, tokenLife } from './format';

describe('format', () => {
  it('signs seeds with a real minus', () => {
    expect(signedSeeds(15)).toBe('+15');
    expect(signedSeeds(-10)).toBe('−10');
    expect(signedSeeds(0)).toBe('0');
  });

  it('uses a 24-hour clock', () => {
    expect(clockTime(new Date(2026, 11, 27, 18, 5))).toBe('18:05');
    expect(clockTime(new Date(2026, 11, 27, 9, 30))).toBe('09:30');
  });

  it('says when and by whom', () => {
    const at = new Date(2026, 11, 28, 18, 20).toISOString();
    expect(activityWhen({ at, by: 'grace', day: 2 })).toBe('Day 2, 18:20, grace');
    expect(activityWhen({ at, by: 'grace' })).toBe('18:20, grace');
  });

  it('words the sign-in length', () => {
    expect(tokenLife(120)).toBe('5 days');
    expect(tokenLife(24)).toBe('1 day');
    expect(tokenLife(36)).toBe('36 hours');
  });

  it('lists fruits with the bonus', () => {
    expect(fruitLine({ peaches: 1, strawberries: 2, oranges: 0, fruitBonus: 39 })).toBe('1 peach, 2 strawberries (+39)');
    expect(fruitLine({ peaches: 0, strawberries: 0, oranges: 0, fruitBonus: 0 })).toBe('No fruits yet');
  });
});
