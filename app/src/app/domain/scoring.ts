// Scores: tapping the finishing order, preset seeds per position, edits, placings and group sums.
// Placings are never stored: they are worked out from the seeds every time (brief section 4).

import { Preset, ScoringMode, SeedResult } from '../core/types';
import { competitionRanks, ordinal } from './placings';

/** A typed seeds value, kept with the position it was typed for. */
export interface SeedEdit {
  value: string;
  /** 0-based position in the finishing order when it was typed. */
  pos: number;
}

/** The half-entered award: who was tapped in which order, and the numbers typed over the presets. */
export interface ScoreEntry {
  /** Entity ids (tribes or groups) in the order they were tapped. */
  order: string[];
  edits: Record<string, SeedEdit>;
}

export const EMPTY_ENTRY: ScoreEntry = { order: [], edits: {} };

/** One tribe or group on the form, in fixed tile order. */
export interface ScoreEntity {
  /** Tribe id ('T1') or group id ('T1A'). */
  id: string;
  tribeId: string;
}

export interface ScoreRow extends ScoreEntity {
  /** 0-based position in the tapped order, or null when not placed yet. */
  position: number | null;
  /** The preset for that position, or null when there is none (or not placed). */
  preset: number | null;
  /** What the seeds field shows. Empty when not placed. */
  value: string;
  /** Seeds as a whole number, or null when the field is empty or not a whole number. */
  seeds: number | null;
  /** The number was typed over the preset at this position. */
  edited: boolean;
  /** Competition-ranked place from the seeds (1st, 2nd, 2nd, 4th), or null when not placed or not a number. */
  place: number | null;
  /** Another placed entry has the same seeds. */
  tied: boolean;
}

/** Preset seeds for a 1-based place, or null when the server has none. */
export function presetFor(presets: readonly Preset[], gameId: string, mode: ScoringMode, place: number): number | null {
  return presets.find((p) => p.gameId === gameId && p.mode === mode && p.place === place)?.seeds ?? null;
}

/** The typed seeds as a whole number (0 or more), or null when it is not one. */
export function parseSeeds(value: string): number | null {
  const text = value.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : null;
}

/** Tap a tile: place it next, or take it back out when it is already placed. */
export function toggleEntity(entry: ScoreEntry, id: string): ScoreEntry {
  const order = entry.order.includes(id) ? entry.order.filter((x) => x !== id) : [...entry.order, id];
  return { ...entry, order };
}

/** Type over a placed entry's seeds. The edit applies only while the entry stays at this position. */
export function editSeeds(entry: ScoreEntry, id: string, value: string): ScoreEntry {
  const pos = entry.order.indexOf(id);
  if (pos < 0) return entry;
  return { ...entry, edits: { ...entry.edits, [id]: { value, pos } } };
}

/**
 * The rows under the tiles, in the same fixed order as `entities`.
 * A placed entry takes the preset for the position it was tapped in, unless a number was typed for it
 * at that same position. If it moves to another position, the preset for the new position applies again.
 */
export function scoreRows(
  entities: readonly ScoreEntity[],
  entry: ScoreEntry,
  presetAt: (place: number) => number | null,
): ScoreRow[] {
  const rows = entities.map((e): ScoreRow => {
    const k = entry.order.indexOf(e.id);
    if (k < 0) {
      return { ...e, position: null, preset: null, value: '', seeds: null, edited: false, place: null, tied: false };
    }
    const preset = presetAt(k + 1);
    const edit = entry.edits[e.id];
    const kept = edit !== undefined && edit.pos === k;
    const value = kept ? edit.value : preset === null ? '' : String(preset);
    const seeds = parseSeeds(value);
    const edited = kept && (preset === null ? edit.value.trim() !== '' : seeds !== preset);
    return { ...e, position: k, preset, value, seeds, edited, place: null, tied: false };
  });

  const ranked = rows.filter((r) => r.seeds !== null);
  const values = ranked.map((r) => r.seeds as number);
  const places = competitionRanks(values);
  ranked.forEach((r, i) => {
    r.place = places[i];
    r.tied = values.filter((v) => v === values[i]).length > 1;
  });
  return rows;
}

/** "tribe" / "group", and the plural when needed. */
export function entityNoun(mode: ScoringMode, count = 1): string {
  const noun = mode === 'group' ? 'group' : 'tribe';
  return count === 1 ? noun : `${noun}s`;
}

/** The line above the tiles: who to tap next. */
export function tapHint(rows: readonly ScoreRow[], mode: ScoringMode): string {
  const placed = rows.filter((r) => r.position !== null).length;
  const noun = entityNoun(mode);
  if (placed === 0) return `Tap the ${noun} that finished first.`;
  if (placed === rows.length) return 'All placed. Check the seeds, then award.';
  return `Tap the ${noun} that finished ${ordinal(placed + 1)}.`;
}

/**
 * Why Award seeds is off, in the words the button shows, or null when it can be sent:
 * "Place 2 more tribes", "Enter seeds for every tribe", "Seeds must be whole numbers".
 */
export function awardProblem(rows: readonly ScoreRow[], mode: ScoringMode): string | null {
  const left = rows.filter((r) => r.position === null).length;
  if (left > 0) return `Place ${left} more ${entityNoun(mode, left)}`;
  if (rows.some((r) => r.value.trim() === '')) return `Enter seeds for every ${entityNoun(mode)}`;
  if (rows.some((r) => r.seeds === null)) return 'Seeds must be whole numbers';
  return null;
}

/** What awardSeeds sends: one result per entity. Only call when awardProblem is null. */
export function awardResults(rows: readonly ScoreRow[]): SeedResult[] {
  return rows.map((r) => ({ entityId: r.id, seeds: r.seeds ?? 0 }));
}

export interface GroupSum {
  tribeId: string;
  /** Sum of the tribe's placed groups, or null when none is placed. */
  sum: number | null;
  placed: number;
  total: number;
}

/** "Tribe totals from this game" in group mode: each tribe's groups added together. */
export function groupSums(rows: readonly ScoreRow[], tribeIds: readonly string[]): GroupSum[] {
  return tribeIds.map((tribeId) => {
    const mine = rows.filter((r) => r.tribeId === tribeId);
    const placed = mine.filter((r) => r.position !== null);
    const sum = placed.length ? placed.reduce((a, r) => a + (r.seeds ?? 0), 0) : null;
    return { tribeId, sum, placed: placed.length, total: mine.length };
  });
}

/**
 * The seeds already saved for a game (getTally `inputs`), as an entry: the finishing order goes by the seeds
 * (most first; equal seeds keep tile order), and each saved number is kept at its position.
 * Null when nothing is saved for any of these entities.
 */
export function savedEntry(entities: readonly ScoreEntity[], inputs: Record<string, number | null>): ScoreEntry | null {
  const saved = entities
    .map((e, i) => ({ id: e.id, i, seeds: inputs[e.id] }))
    .filter((x): x is { id: string; i: number; seeds: number } => typeof x.seeds === 'number');
  if (!saved.length) return null;
  saved.sort((a, b) => b.seeds - a.seeds || a.i - b.i);
  const order = saved.map((x) => x.id);
  const edits = Object.fromEntries(saved.map((x, pos) => [x.id, { value: String(x.seeds), pos }]));
  return { order, edits };
}
