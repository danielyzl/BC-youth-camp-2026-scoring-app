import { competitionRanks, isTied, ordinal, rankBars } from './placings';

describe('competitionRanks', () => {
  it('ranks distinct values from the highest', () => {
    expect(competitionRanks([60, 120, 80, 100])).toEqual([4, 1, 3, 2]);
  });

  it('gives equal values a shared place and skips the next (1st, 2nd, 2nd, 4th)', () => {
    expect(competitionRanks([100, 80, 80, 40])).toEqual([1, 2, 2, 4]);
  });

  it('handles all equal', () => {
    expect(competitionRanks([5, 5, 5])).toEqual([1, 1, 1]);
  });

  it('handles an empty list', () => {
    expect(competitionRanks([])).toEqual([]);
  });
});

describe('isTied', () => {
  it('is true only for values that appear more than once', () => {
    const v = [100, 80, 80, 40];
    expect(v.map((_, i) => isTied(v, i))).toEqual([false, true, true, false]);
  });
});

describe('ordinal', () => {
  it('writes English ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd',
    ]);
  });
});

describe('rankBars', () => {
  it('sizes bars against the top total and marks shared places', () => {
    const rows = rankBars([
      { rank: 1, total: 400 },
      { rank: 2, total: 200 },
      { rank: 2, total: 200 },
      { rank: 4, total: 0 },
    ]);
    expect(rows.map((r) => r.pct)).toEqual([100, 50, 50, 2]);
    expect(rows.map((r) => r.tied)).toEqual([false, true, true, false]);
  });
});
