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
  | 'percent_of_target' // Bird Is Hungry
  | 'from_each_other' // Storms
  | 'percent_of_own' // Good / Better / Best Soil
  | 'fixed' // Small Harvest, Shared Blessings
  | 'halve_next_award' // Rocky Ground
  | 'attack_recorded_only' // other attack cards: 0 seeds, still recorded
  | 'recorded_only' // other power cards
  | 'needs_target' // a target is needed first
  | 'reverse_attack' // response: give back what the attack took
  | 'cancel_halve'; // response to Rocky Ground

export interface Suggestion {
  lines: SuggestedLine[];
  rule: SuggestionRule;
  /** For the percentage rules: the percentage used (5, 10, 15). */
  percent?: number;
}

const SOIL: Record<string, number> = { goodsoil: 0.05, bettersoil: 0.1, bestsoil: 0.15 };
const BIRD_SHARE = 0.05;
const STORMS_EACH = 5;
const SMALL_HARVEST = 10;
const SHARED_EACH = 8;

/** One function for rounding a percentage of seeds, so the rule can change in one place. */
export function percentOf(seeds: number, share: number): number {
  return Math.round(seeds * share);
}

export function isAttackCard(card: string): boolean {
  return cardArt(card)?.kind === 'attack';
}

/**
 * Suggested seed changes for a play (not a response; see suggestResponse).
 * `totals` holds every tribe's current subtotal before the fruit bonus, keyed by tribe id;
 * its keys are also the list of tribes (for Storms).
 */
export function suggestEffects(
  card: string,
  playerId: TribeId,
  targetId: TribeId | null,
  totals: Record<TribeId, number>,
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
        rule: 'percent_of_target',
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
    case 'goodsoil':
    case 'bettersoil':
    case 'bestsoil':
      return {
        lines: [{ tribeId: playerId, seeds: percentOf(seedsOf(playerId), SOIL[id]) }],
        rule: 'percent_of_own',
        percent: Math.round(SOIL[id] * 100),
      };
    case 'smallharvest':
      return { lines: [{ tribeId: playerId, seeds: SMALL_HARVEST }], rule: 'fixed' };
    case 'shared':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return {
        lines: [
          { tribeId: playerId, seeds: SHARED_EACH },
          { tribeId: targetId, seeds: SHARED_EACH },
        ],
        rule: 'fixed',
      };
    case 'rocky':
      if (!targetId) return { lines: [], rule: 'needs_target' };
      return { lines: [{ tribeId: targetId, seeds: 0, flag: 'halve_next_award' }], rule: 'halve_next_award' };
    default:
      if (isAttackCard(card)) {
        if (!targetId) return { lines: [], rule: 'needs_target' };
        return { lines: [{ tribeId: targetId, seeds: 0 }], rule: 'attack_recorded_only' };
      }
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
 * Suggested seed changes for a defensive card answering `original`.
 * - The attack took seeds from the responder: give the same amount back and take it off the attacker.
 * - Rocky Ground aimed at the responder: 0 seeds with flag "cancel_halve_next_award".
 * - Otherwise: recorded only.
 */
export function suggestResponse(original: AnsweredPlay, responderId: TribeId): Suggestion {
  const lost = original.effects.find((e) => e.tribeId === responderId && e.seeds < 0);
  if (lost) {
    const n = Math.abs(lost.seeds);
    return {
      lines: [
        { tribeId: responderId, seeds: n },
        { tribeId: original.tribeId, seeds: -n },
      ],
      rule: 'reverse_attack',
    };
  }
  if (cardIdOf(original.card) === 'rocky' && original.targetTribeId === responderId) {
    return { lines: [{ tribeId: responderId, seeds: 0, flag: 'cancel_halve_next_award' }], rule: 'cancel_halve' };
  }
  return { lines: [], rule: 'recorded_only' };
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
