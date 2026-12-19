// Game rows from getConfig and getTally.

import { ScoredStatus } from './types';

interface Row {
  gameId: string;
  parentId: string;
  rowType: string;
  scored: ScoredStatus;
}

/**
 * The backend's `scored` for a container row (the Amazing Race heading) is always 'none': the Sheet works it
 * out from the container's own score cells, which stay blank (only its stations are scored).
 * Here it comes from the stations instead: 'full' when all are scored, 'partial' when some are.
 */
export function withContainerStatus<T extends Row>(rows: T[]): T[] {
  return rows.map((row) => {
    if (row.rowType !== 'container') return row;
    const stations = rows.filter((r) => r.parentId === row.gameId);
    if (!stations.length) return row;
    const full = stations.filter((s) => s.scored === 'full').length;
    const any = stations.some((s) => s.scored !== 'none');
    const scored: ScoredStatus = full === stations.length ? 'full' : any ? 'partial' : 'none';
    return { ...row, scored };
  });
}
