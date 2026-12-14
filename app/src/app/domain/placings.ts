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
