// Card play rules (brief section 4, v1.1: physical cards, flexible play, no pass).
// The suggested seed changes are placeholders; the game master can edit every number.
// Percentage base (DECIDED): the tribe's current subtotal excluding the fruit bonus
// ("Before fruit bonus"). Pass those subtotals as `totals`, never the displayed total.

import { cardArt, cardIdOf, isDefensive } from '../core/cards';
import { CardFlag, CardPlay, TribeId } from '../core/types';

export interface SuggestedLine {
  tribeId: TribeId;
  seeds: number;
  flag?: CardFlag;
}

/** Which rule made the suggestion; the screen turns it into a note. */
export type SuggestionRule =
  | 'steal_percent' // Bird Is Hungry: target loses a share, the player gains it
  | 'from_each_other' // Storms
  | 'percent_of_own' // Good / Better / Best Soil
  | 'both_gain' // Rains of Blessings
  | 'restore_lost' // Living Waters
  | 'seeds_to_fruit' // Photosynthesis (the fruit is added by hand on Fruits)
  | 'cut_percent' // Small Wither
  | 'fruit_only' // Thorn Trap, Fruitful Exchange: the fruit moves by hand, no seeds
  | 'recorded_only' // nothing to suggest
  | 'needs_target' // a target is needed first
  | 'block_attack' // Shield of Faith: give back what the attack took, off the attacker
  | 'pass_attack_on'; // Reap What You Sow: give back what the attack took, off the chosen tribe

export interface Suggestion {
  lines: SuggestedLine[];
  rule: SuggestionRule;
  /** For the percentage rules: the percentage used (5, 10, 15, 50). */
  percent?: number;
  /** Living Waters: the seeds lost to attacks today that the percentage is taken of. */
  base?: number;
}

// Placeholder amounts (brief section 4), all editable on the screen.
const SOIL: Record<string, number> = { goodsoil: 0.05, bettersoil: 0.1, bestsoil: 0.15 };
const BIRD_SHARE = 0.05;
const STORMS_EACH = 15;
const RAINS_EACH = 8;
const LIVING_WATERS_SHARE = 0.5;
const PHOTOSYNTHESIS_COST = 20;
const WITHER_SHARE = 0.1;

/** One function for rounding a percentage of seeds, so the rule can change in one place. */
export function percentOf(seeds: number, share: number): number {
  return Math.round(seeds * share);
}

export function isAttackCard(card: string): boolean {
  return cardArt(card)?.kind === 'attack';
}

/**
 * Seeds `tribeId` lost to attacks among `plays` (Living Waters' base): the sum of its negative
 * effects from attack plays that are not undone. Pass today's plays.
 */
export function seedsLostToAttacks(plays: readonly CardPlay[], tribeId: TribeId): number {
  return plays
    .filter((p) => isLive(p) && !isResponse(p) && isAttackCard(p.card))
    .flatMap((p) => p.effects)
    .filter((e) => e.tribeId === tribeId && e.seeds < 0)
    .reduce((sum, e) => sum - e.seeds, 0);
}

/**
 * Suggested seed changes for a play (not a response; see suggestResponse).
 * `totals` holds every tribe's current subtotal before the fruit bonus, keyed by tribe id;
 * its keys are also the list of tribes (for Storms). `todaysPlays` is for Living Waters.
 */
export function suggestEffects(
  card: string,
  playerId: TribeId,
  targetId: TribeId | null,
  totals: Record<TribeId, number>,
  todaysPlays: readonly CardPlay[] = [],
): Suggestion {
  const id = cardIdOf(card);
  const others = Object.keys(totals).filter((t) => t !== playerId);
  const seedsOf = (t: TribeId) => totals[t] ?? 0;

  switch (id) {
    case 'bird': {
      if (!targetId) return { lines: [], rule: 'needs_target' };
      const n = percentOf(seedsOf(targetId), BIRD_SHARE);
      return {
        lines: [
          { tribeId: playerId, seeds: n },
          { tribeId: targetId, seeds: -n },
        ],
        rule: 'steal_percent',
        percent: BIRD_SHARE * 100,
      };
    }
    case 'storms':
      return {
        lines: [
          { tribeId: playerId, seeds: STORMS_EACH * others.length },
          ...others.map((t) => ({ tribeId: t, seeds: -STORMS_EACH })),
        ],
        rule: 'from_each_other',
      };
    case 'rains':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return {
        lines: [
          { tribeId: playerId, seeds: RAINS_EACH },
          { tribeId: targetId, seeds: RAINS_EACH },
        ],
        rule: 'both_gain',
      };
    case 'goodsoil':
    case 'bettersoil':
    case 'bestsoil':
      return {
        lines: [{ tribeId: playerId, seeds: percentOf(seedsOf(playerId), SOIL[id]) }],
        rule: 'percent_of_own',
        percent: Math.round(SOIL[id] * 100),
      };
    case 'livingwater': {
      const lost = seedsLostToAttacks(todaysPlays, playerId);
      return {
        lines: [{ tribeId: playerId, seeds: percentOf(lost, LIVING_WATERS_SHARE) }],
        rule: 'restore_lost',
        percent: LIVING_WATERS_SHARE * 100,
        base: lost,
      };
    }
    case 'photosynthesis':
      return { lines: [{ tribeId: playerId, seeds: -PHOTOSYNTHESIS_COST }], rule: 'seeds_to_fruit' };
    case 'wither':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return {
        lines: [{ tribeId: targetId, seeds: -percentOf(seedsOf(targetId), WITHER_SHARE) }],
        rule: 'cut_percent',
        percent: WITHER_SHARE * 100,
      };
    case 'thorn':
    case 'fruitful':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return { lines: [{ tribeId: targetId, seeds: 0 }], rule: 'fruit_only' };
    default:
      return { lines: [], rule: 'recorded_only' };
  }
}

/** The parts of a play that suggestResponse reads (a CardPlay fits). */
export interface AnsweredPlay {
  tribeId: TribeId;
  card: string;
  targetTribeId: TribeId | null;
  effects: { tribeId: TribeId; seeds: number }[];
}

/**
 * Suggested seed changes for a defensive card (`shield` or `reap`) answering `original`.
 * If the attack took seeds from the responder, it gets them back, and the same amount comes off
 * the attacker (Shield of Faith) or the chosen tribe (Reap What You Sow). Otherwise recorded only.
 */
export function suggestResponse(
  card: string,
  original: AnsweredPlay,
  responderId: TribeId,
  targetId: TribeId | null,
): Suggestion {
  const reap = cardIdOf(card) === 'reap';
  if (reap && !targetId) return { lines: [], rule: 'needs_target' };
  const lost = original.effects.find((e) => e.tribeId === responderId && e.seeds < 0);
  if (!lost) return { lines: [], rule: 'recorded_only' };
  const n = Math.abs(lost.seeds);
  return {
    lines: [
      { tribeId: responderId, seeds: n },
      { tribeId: reap ? (targetId as TribeId) : original.tribeId, seeds: -n },
    ],
    rule: reap ? 'pass_attack_on' : 'block_attack',
  };
}

export function isLive(p: CardPlay): boolean {
  return p.status !== 'Voided';
}

export function isResponse(p: Pick<CardPlay, 'respondsToPlayId' | 'card'>): boolean {
  return !!p.respondsToPlayId;
}

/**
 * Per tribe, what it played in `round` (responses left out: they do not count as the tribe's play).
 * Tribes with no play have no key. A tribe can have more than one: there is no limit.
 */
export function roundSummary(plays: readonly CardPlay[], round: number): Record<TribeId, CardPlay[]> {
  const out: Record<TribeId, CardPlay[]> = {};
  for (const p of plays) {
    if (!isLive(p) || isResponse(p) || p.round !== round) continue;
    (out[p.tribeId] ??= []).push(p);
  }
  return out;
}

/** After a send: the first tribe (in tile order) that has not played this round, else the same tribe. */
export function nextTribe(order: readonly TribeId[], summary: Record<TribeId, CardPlay[]>, current: TribeId): TribeId {
  return order.find((t) => !summary[t]?.length) ?? current;
}

/**
 * Attacks that hit `tribeId` (aimed at it, or took seeds from it) and that it has not answered yet,
 * newest first. Used for "Which attack is it answering?".
 */
export function unansweredAttacks(plays: readonly CardPlay[], tribeId: TribeId): CardPlay[] {
  const live = plays.filter(isLive);
  const answered = new Set(
    live.filter((p) => p.tribeId === tribeId && p.respondsToPlayId).map((p) => p.respondsToPlayId),
  );
  return live
    .map((p, i) => ({ p, i }))
    .filter(
      ({ p }) =>
        !isResponse(p) &&
        p.tribeId !== tribeId &&
        isAttackCard(p.card) &&
        !answered.has(p.playId) &&
        (p.targetTribeId === tribeId || p.effects.some((e) => e.tribeId === tribeId && e.seeds < 0)),
    )
    .sort((a, b) => b.p.enteredAt.localeCompare(a.p.enteredAt) || b.i - a.i)
    .map(({ p }) => p);
}

export { isDefensive };
