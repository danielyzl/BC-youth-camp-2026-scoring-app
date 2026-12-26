import { computeTotals } from './totals';

const RATES = { peach: 0.05, strawberry: 0.03, orange: 0.01 };

describe('computeTotals', () => {
  it('adds games, daily and cards before the fruit bonus, and the finale after', () => {
    const r = computeTotals(
      { games: 400, daily: 50, cards: 40, adjustments: 0, finale: 100, fruits: { peach: 1, strawberry: 1, orange: 0 } },
      RATES,
    );
    expect(r.subtotal).toBe(490);
    expect(r.multiplier).toBe(1.08);
    expect(r.bonus).toBe(39);
    expect(r.total).toBe(490 + 39 + 100);
  });

  it('does not apply the fruit bonus to the finale', () => {
    const r = computeTotals(
      { games: 0, daily: 0, cards: 0, adjustments: 0, finale: 200, fruits: { peach: 5, strawberry: 0, orange: 0 } },
      RATES,
    );
    expect(r.bonus).toBe(0);
    expect(r.total).toBe(200);
  });

  it('allows negative card changes', () => {
    const r = computeTotals(
      { games: 100, daily: 0, cards: -20, adjustments: 0, finale: 0, fruits: { peach: 0, strawberry: 0, orange: 0 } },
      RATES,
    );
    expect(r.subtotal).toBe(80);
    expect(r.total).toBe(80);
  });

  it('counts adjustments before the fruit bonus', () => {
    const r = computeTotals(
      { games: 100, daily: 0, cards: 0, adjustments: 20, finale: 0, fruits: { peach: 2, strawberry: 0, orange: 0 } },
      RATES,
    );
    expect(r.subtotal).toBe(120);
    expect(r.bonus).toBe(12);
    expect(r.total).toBe(132);
  });
});
