/**
 * Competition ranking: place = 1 + number of entries with more seeds.
 * Equal seeds share a place (1st, 2nd, 2nd, 4th). Placings are never stored.
 */
export function competitionRanks(values: readonly number[]): number[] {
  return values.map((v) => 1 + values.filter((o) => o > v).length);
}

/** True when another entry has the same value (show "tied"). */
export function isTied(values: readonly number[], index: number): boolean {
  const v = values[index];
  return values.filter((o) => o === v).length > 1;
}

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

export interface RankedRow {
  rank: number;
  total: number;
}

/**
 * Board and Tally rows: each tribe's bar width (% of the top total, at least 2 so a bar always shows)
 * and whether it shares its place ("tied").
 */
export function rankBars<T extends RankedRow>(rows: readonly T[]): (T & { pct: number; tied: boolean })[] {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return rows.map((r) => ({
    ...r,
    pct: Math.max(2, Math.round((r.total / max) * 100)),
    tied: rows.filter((o) => o.rank === r.rank).length > 1,
  }));
}
